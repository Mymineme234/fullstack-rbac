const mongoose = require('mongoose');
function fail(res, status, code, message, details) {
  const error = { code, message };
  if (details && details.length) error.details = details;
  return res.status(status).json({ error });
}
const detail = (field, issue, message) => ({ field, issue, message });
function notAllowedFields(body, allowed) {
  return Object.keys(body || {}).filter(k => !allowed.includes(k))
    .map(k => detail(k, 'FIELD_NOT_ALLOWED', `Trường '${k}' không được phép gửi lên endpoint này.`));
}
const isObjectId = id => typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id) && mongoose.isValidObjectId(id);
function parsePaging(query, details) {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 10 : Number(query.limit);
  if ((query.page !== undefined && typeof query.page !== 'string') || !Number.isSafeInteger(page) || page < 1)
    details.push(detail('page', 'INVALID_VALUE', 'page phải là số nguyên ≥ 1.'));
  if ((query.limit !== undefined && typeof query.limit !== 'string') || !Number.isInteger(limit) || limit < 1 || limit > 100)
    details.push(detail('limit', 'OUT_OF_RANGE', 'limit phải trong khoảng 1–100.'));
  if (Number.isSafeInteger(page) && Number.isInteger(limit) && !Number.isSafeInteger((page - 1) * limit))
    details.push(detail('page', 'OUT_OF_RANGE', 'page quá lớn.'));
  return { page, limit };
}
function parseSort(raw, allowed, details) {
  const sort = {};
  if (typeof raw !== 'string' || !raw.trim()) {
    details.push(detail('sort', 'INVALID_VALUE', 'sort không hợp lệ.'));
    return sort;
  }
  for (const part of raw.split(',').map(s => s.trim()).filter(Boolean)) {
    const field = part.replace(/^-/, '');
    if (!allowed.includes(field)) {
      details.push(detail('sort', 'FIELD_NOT_SORTABLE', `Không sắp xếp được theo '${field}'.`));
      continue;
    }
    sort[field] = part.startsWith('-') ? -1 : 1;
  }
  if (!Object.keys(sort).length && !details.some(d => d.field === 'sort'))
    details.push(detail('sort', 'INVALID_VALUE', 'sort không hợp lệ.'));
  return sort;
}
const escapeRegex = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pageMeta = (page, limit, totalItems) => ({ page, limit, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / limit)) });
const roleSummary = r => ({ id: String(r._id), code: r.code, name: r.name });
function userView(u) {
  return { id: String(u._id), email: u.email, fullName: u.fullName, phone: u.phone,
    status: u.status, roles: (u.roles || []).filter(r => r && r.code).map(roleSummary),
    lastLoginAt: u.lastLoginAt, createdAt: u.createdAt, updatedAt: u.updatedAt };
}
function roleView(r, userCount) {
  return { id: String(r._id), code: r.code, name: r.name, description: r.description,
    isSystem: r.isSystem, permissions: [...r.permissions], userCount, createdAt: r.createdAt, updatedAt: r.updatedAt };
}
const permissionView = p => ({ code: p.code, resource: p.resource, action: p.action, description: p.description });
const isBodyObject = b => b !== null && typeof b === 'object' && !Array.isArray(b);
function bodyDetails(body, allowed) {
  return isBodyObject(body) ? notAllowedFields(body, allowed) : [detail('body', 'INVALID_TYPE', 'Body phải là đối tượng JSON.')];
}
function queryDetails(query, allowed) {
  return Object.keys(query).filter(k => !allowed.includes(k)).map(k => detail(k, 'FIELD_NOT_ALLOWED', `Tham số '${k}' không được hỗ trợ.`));
}
function validateSearch(q, details) {
  if (q !== undefined && (typeof q !== 'string' || q.trim().length < 2))
    details.push(detail('q', 'INVALID_VALUE', 'Từ khóa phải có ít nhất 2 ký tự.'));
}
module.exports = { fail, detail, notAllowedFields, isObjectId, parsePaging, parseSort, escapeRegex, pageMeta,
  userView, roleView, roleSummary, permissionView, isBodyObject, bodyDetails, queryDetails, validateSearch };
