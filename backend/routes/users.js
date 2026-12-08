const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Role = require('../models/Role');
const { authenticate, requirePermission } = require('../middleware/auth');
const { missingPermissions, isLastSuperAdmin } = require('../utils/rbac');
const { fail, detail, bodyDetails, queryDetails, validateSearch, isObjectId, parsePaging, parseSort, escapeRegex, pageMeta, userView, roleSummary } = require('../utils/http');
const router = express.Router();
router.use(authenticate);
const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
const invalid = (res, details) => fail(res, 400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ.', details);
const forbiddenSelf = res => fail(res, 403, 'SELF_ACTION_FORBIDDEN', 'Không được thực hiện thao tác này trên chính mình.');
const lastAdmin = res => fail(res, 409, 'LAST_SUPER_ADMIN', 'Phải còn ít nhất một super-admin đang hoạt động.');
const escalation = res => fail(res, 403, 'PRIVILEGE_ESCALATION', 'Không được phép cấp hoặc gỡ vai trò vượt quá quyền của bản thân.');
const sameUser = req => String(req.user._id) === String(req.target._id);
async function loadUser(req, res, next) {
  const { userId } = req.params;
  const user = isObjectId(userId) ? await User.findOne({ _id: userId, status: { $ne: 'deleted' } }).populate('roles') : null;
  if (!user) return fail(res, 404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng.');
  req.target = user;
  next();
}
async function loadRole(req, res, next) {
  const { roleId } = req.params;
  const role = isObjectId(roleId) ? await Role.findById(roleId) : null;
  if (!role) return fail(res, 404, 'ROLE_NOT_FOUND', 'Không tìm thấy vai trò.');
  req.role = role;
  next();
}
function validateUserFields(body, details, creating = false) {
  for (const key of ['email', 'fullName']) {
    if ((creating || Object.hasOwn(body, key)) && (typeof body[key] !== 'string' || !body[key].trim()))
      details.push(detail(key, 'INVALID_VALUE', `${key} phải là chuỗi không rỗng.`));
  }
  if (Object.hasOwn(body, 'phone') && body.phone !== null && (typeof body.phone !== 'string' || !/^\+[1-9]\d{7,14}$/.test(body.phone)))
    details.push(detail('phone', 'INVALID_VALUE', 'Số điện thoại phải theo định dạng E.164 hoặc null.'));
}
// U1: danh sách người dùng
router.get('/', requirePermission('users:read'), async (req, res) => {
  const q = req.query;
  const details = queryDetails(q, ['q', 'status', 'roleId', 'sort', 'page', 'limit']);
  const { page, limit } = parsePaging(q, details);
  const sort = parseSort(q.sort ?? '-createdAt', ['fullName', 'email', 'createdAt', 'lastLoginAt'], details);
  if (q.status !== undefined && !['active', 'locked'].includes(q.status)) details.push(detail('status', 'INVALID_VALUE', 'status phải là active hoặc locked.'));
  if (q.roleId !== undefined && !isObjectId(q.roleId)) details.push(detail('roleId', 'INVALID_VALUE', 'ID vai trò không hợp lệ.'));
  validateSearch(q.q, details);
  if (details.length) return fail(res, 400, 'INVALID_QUERY_PARAMETER', 'Tham số truy vấn không hợp lệ.', details);
  const filter = { status: q.status || { $ne: 'deleted' } };
  if (q.roleId) filter.roles = q.roleId;
  if (q.q) {
    const re = { $regex: escapeRegex(q.q.trim()), $options: 'i' };
    filter.$or = [{ fullName: re }, { email: re }];
  }
  const [items, totalItems] = await Promise.all([
    User.find(filter).sort({ ...sort, _id: 1 }).skip((page - 1) * limit).limit(limit).populate('roles'),
    User.countDocuments(filter),
  ]);
  res.json({ data: items.map(userView), meta: pageMeta(page, limit, totalItems) });
});
// U2: tạo người dùng
router.post('/', requirePermission('users:create'), async (req, res) => {
  const body = req.body ?? {};
  const details = bodyDetails(body, ['email', 'fullName', 'phone', 'password', 'roleIds']);
  validateUserFields(body, details, true);
  if (!body.password) details.push(detail('password', 'REQUIRED', 'Mật khẩu không được để trống.'));
  else if (typeof body.password !== 'string' || !PASSWORD_RE.test(body.password)) details.push(detail('password', 'WEAK_PASSWORD', 'Mật khẩu tối thiểu 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt.'));
  else if (Buffer.byteLength(body.password, 'utf8') > 72) details.push(detail('password', 'INVALID_VALUE', 'Mật khẩu tối đa 72 byte khi dùng bcrypt.'));
  if (body.roleIds !== undefined && (!Array.isArray(body.roleIds) || !body.roleIds.every(isObjectId))) details.push(detail('roleIds', 'INVALID_VALUE', 'Danh sách ID vai trò không hợp lệ.'));
  if (details.length) return invalid(res, details);
  const roleIds = [...new Set((body.roleIds || []).map(id => id.toLowerCase()))];
  let roles;
  if (roleIds.length) {
    if (!req.permissions.has('roles:assign')) return fail(res, 403, 'FORBIDDEN', 'Gán role khi tạo người dùng cần quyền roles:assign.');
    roles = await Role.find({ _id: { $in: roleIds } });
    if (roles.length !== roleIds.length) return fail(res, 400, 'ROLE_NOT_FOUND', 'Có role không tồn tại trong roleIds.');
    if (missingPermissions(roles.flatMap(r => r.permissions), req.permissions).length) return escalation(res);
  } else {
    roles = await Role.find({ code: 'member' });
    if (!roles.length) return fail(res, 500, 'INTERNAL_ERROR', 'Chưa có vai trò member mặc định.');
  }
  if (await User.exists({ email: body.email.trim().toLowerCase() })) return fail(res, 409, 'EMAIL_ALREADY_EXISTS', 'Email đã được sử dụng.');
  const user = await User.create({ email: body.email, fullName: body.fullName, phone: body.phone ?? null,
    passwordHash: await bcrypt.hash(body.password, 10), roles: roles.map(r => r._id) });
  await user.populate('roles');
  res.status(201).location(`${req.baseUrl}/${user._id}`).json(userView(user));
});
// U3: chi tiết
router.get('/:userId', requirePermission('users:read'), loadUser, (req, res) => res.json(userView(req.target)));
// U4: sửa từng trường
router.patch('/:userId', requirePermission('users:update'), loadUser, async (req, res) => {
  const body = req.body ?? {};
  const user = req.target;
  const allowed = ['fullName', 'phone', 'email', 'status'];
  const details = bodyDetails(body, allowed);
  validateUserFields(body, details);
  if (Object.hasOwn(body, 'status') && !['active', 'locked'].includes(body.status)) details.push(detail('status', 'INVALID_VALUE', 'status phải là active hoặc locked.'));
  if (details.length) return invalid(res, details);
  if (body.status === 'locked') {
    if (sameUser(req)) return forbiddenSelf(res);
    if (await isLastSuperAdmin(user)) return lastAdmin(res);
  }
  if (Object.hasOwn(body, 'email') && await User.exists({ email: body.email.trim().toLowerCase(), _id: { $ne: user._id } }))
    return fail(res, 409, 'EMAIL_ALREADY_EXISTS', 'Email đã được sử dụng.');
  for (const k of allowed) if (Object.hasOwn(body, k)) user[k] = body[k];
  await user.save();
  res.json(userView(user));
});
// U5: xóa mềm
router.delete('/:userId', requirePermission('users:delete'), loadUser, async (req, res) => {
  if (sameUser(req)) return forbiddenSelf(res);
  if (await isLastSuperAdmin(req.target)) return lastAdmin(res);
  req.target.status = 'deleted';
  await req.target.save();
  res.status(204).end();
});
// UR1: xem vai trò
router.get('/:userId/roles', requirePermission('users:read'), loadUser, (req, res) => {
  const data = req.target.roles.filter(Boolean).map(roleSummary);
  res.json({ data, meta: { totalItems: data.length } });
});
// UR2: gán vai trò, gọi lặp lại không tạo trùng
router.put('/:userId/roles/:roleId', requirePermission('roles:assign'), loadUser, loadRole, async (req, res) => {
  if (missingPermissions(req.role.permissions, req.permissions).length) return escalation(res);
  await User.updateOne({ _id: req.target._id, status: { $ne: 'deleted' } }, { $addToSet: { roles: req.role._id } });
  res.status(204).end();
});
// UR3: gỡ vai trò
router.delete('/:userId/roles/:roleId', requirePermission('roles:assign'), loadUser, loadRole, async (req, res) => {
  if (sameUser(req)) return forbiddenSelf(res);
  if (missingPermissions(req.role.permissions, req.permissions).length) return escalation(res);
  if (req.role.code === 'super-admin' && await isLastSuperAdmin(req.target)) return lastAdmin(res);
  await User.updateOne({ _id: req.target._id, status: { $ne: 'deleted' } }, { $pull: { roles: req.role._id } });
  res.status(204).end();
});
module.exports = router;
