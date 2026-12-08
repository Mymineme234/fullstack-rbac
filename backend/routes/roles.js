const express = require('express');
const User = require('../models/User');
const Role = require('../models/Role');
const Permission = require('../models/Permission');
const { authenticate, requirePermission } = require('../middleware/auth');
const { missingPermissions } = require('../utils/rbac');
const { fail, detail, bodyDetails, queryDetails, validateSearch, isObjectId, parsePaging, parseSort, escapeRegex, pageMeta, roleView, permissionView } = require('../utils/http');
const router = express.Router();
router.use(authenticate);
const countUsers = roleId => User.countDocuments({ roles: roleId, status: { $ne: 'deleted' } });
const invalid = (res, details) => fail(res, 400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ.', details);
const protectedRole = res => fail(res, 409, 'SYSTEM_ROLE_PROTECTED', 'Không được xóa hoặc thay đổi bộ quyền của vai trò hệ thống.');
const escalation = res => fail(res, 403, 'PRIVILEGE_ESCALATION', 'Không được thay đổi quyền vượt quá quyền của bản thân.');
async function loadRole(req, res, next) {
  const role = isObjectId(req.params.roleId) ? await Role.findById(req.params.roleId) : null;
  if (!role) return fail(res, 404, 'ROLE_NOT_FOUND', 'Không tìm thấy vai trò.');
  req.role = role;
  next();
}
async function checkPermissionList(perms) {
  if (!Array.isArray(perms) || !perms.every(p => typeof p === 'string'))
    return { status: 400, code: 'VALIDATION_ERROR', details: [detail('permissions', 'INVALID_TYPE', 'permissions phải là mảng mã quyền.')] };
  const known = new Set((await Permission.find({ code: { $in: perms } })).map(p => p.code));
  const unknown = [...new Set(perms.filter(p => !known.has(p)))];
  if (unknown.length) return { status: 400, code: 'PERMISSION_NOT_FOUND', details: unknown.map(p => detail('permissions', 'NOT_FOUND', `Quyền '${p}' không tồn tại.`)) };
  return null;
}
const permissionError = (res, err) => fail(res, err.status, err.code, 'Danh sách quyền không hợp lệ.', err.details);
function validateRoleFields(body, details, creating = false) {
  for (const k of creating ? ['code', 'name'] : ['name']) {
    if ((creating || Object.hasOwn(body, k)) && (typeof body[k] !== 'string' || !body[k].trim()))
      details.push(detail(k, 'INVALID_VALUE', `${k} phải là chuỗi không rỗng.`));
  }
  if (Object.hasOwn(body, 'description') && body.description !== null && typeof body.description !== 'string')
    details.push(detail('description', 'INVALID_TYPE', 'description phải là chuỗi hoặc null.'));
}
// R1: danh sách vai trò
router.get('/', requirePermission('roles:read'), async (req, res) => {
  const q = req.query;
  const details = queryDetails(q, ['q', 'page', 'limit', 'sort']);
  const { page, limit } = parsePaging(q, details);
  const sort = parseSort(q.sort ?? 'name', ['name', 'code', 'createdAt'], details);
  validateSearch(q.q, details);
  if (details.length) return fail(res, 400, 'INVALID_QUERY_PARAMETER', 'Tham số truy vấn không hợp lệ.', details);
  const filter = {};
  if (q.q) {
    const re = { $regex: escapeRegex(q.q.trim()), $options: 'i' };
    filter.$or = [{ name: re }, { code: re }];
  }
  const [roles, totalItems] = await Promise.all([
    Role.find(filter).sort({ ...sort, _id: 1 }).skip((page - 1) * limit).limit(limit), Role.countDocuments(filter),
  ]);
  const counts = await Promise.all(roles.map(r => countUsers(r._id)));
  res.json({ data: roles.map((r, i) => roleView(r, counts[i])), meta: pageMeta(page, limit, totalItems) });
});
// R2: tạo vai trò
router.post('/', requirePermission('roles:create'), async (req, res) => {
  const body = req.body ?? {};
  const details = bodyDetails(body, ['code', 'name', 'description', 'permissions']);
  validateRoleFields(body, details, true);
  if (details.length) return invalid(res, details);
  const perms = body.permissions === undefined ? [] : body.permissions;
  const err = await checkPermissionList(perms);
  if (err) return permissionError(res, err);
  if (missingPermissions(perms, req.permissions).length) return escalation(res);
  if (await Role.exists({ code: body.code.trim() })) return fail(res, 409, 'ROLE_CODE_EXISTS', 'Mã vai trò đã tồn tại.');
  const role = await Role.create({ code: body.code, name: body.name, description: body.description ?? null, isSystem: false, permissions: [...new Set(perms)] });
  res.status(201).location(`${req.baseUrl}/${role._id}`).json(roleView(role, 0));
});
// R3: chi tiết vai trò
router.get('/:roleId', requirePermission('roles:read'), loadRole, async (req, res) => res.json(roleView(req.role, await countUsers(req.role._id))));
// R4: sửa tên và mô tả
router.patch('/:roleId', requirePermission('roles:update'), loadRole, async (req, res) => {
  const body = req.body ?? {};
  const details = bodyDetails(body, ['name', 'description']);
  validateRoleFields(body, details);
  if (details.length) return invalid(res, details);
  for (const k of ['name', 'description']) if (Object.hasOwn(body, k)) req.role[k] = body[k];
  await req.role.save();
  res.json(roleView(req.role, await countUsers(req.role._id)));
});
// R5: xóa vai trò
router.delete('/:roleId', requirePermission('roles:delete'), loadRole, async (req, res) => {
  if (req.role.isSystem) return protectedRole(res);
  if (await countUsers(req.role._id)) return fail(res, 409, 'ROLE_IN_USE', 'Vai trò đang được gán cho người dùng.');
  await req.role.deleteOne();
  res.status(204).end();
});
// RP1: xem quyền của vai trò
router.get('/:roleId/permissions', requirePermission('roles:read'), loadRole, async (req, res) => {
  const items = await Permission.find({ code: { $in: req.role.permissions } }).sort({ resource: 1, code: 1 });
  res.json({ data: items.map(permissionView), meta: { totalItems: items.length } });
});
// RP2: thay toàn bộ tập quyền
router.put('/:roleId/permissions', requirePermission('roles:update'), loadRole, async (req, res) => {
  const body = req.body ?? {};
  const details = bodyDetails(body, ['permissions']);
  if (details.length) return invalid(res, details);
  const err = await checkPermissionList(body.permissions);
  if (err) return permissionError(res, err);
  if (req.role.isSystem) return protectedRole(res);
  const oldSet = new Set(req.role.permissions);
  const newSet = new Set(body.permissions);
  const added = [...newSet].filter(p => !oldSet.has(p));
  const removed = [...oldSet].filter(p => !newSet.has(p));
  if (missingPermissions([...added, ...removed], req.permissions).length) return escalation(res);
  req.role.permissions = [...newSet];
  await req.role.save();
  res.json(roleView(req.role, await countUsers(req.role._id)));
});
module.exports = router;
