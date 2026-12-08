const express = require('express');
const Permission = require('../models/Permission');
const { authenticate, requirePermission } = require('../middleware/auth');
const { fail, detail, queryDetails, permissionView } = require('../utils/http');
const router = express.Router();
router.get('/', authenticate, requirePermission('permissions:read'), async (req, res) => {
  const details = queryDetails(req.query, ['resource']);
  const resource = req.query.resource;
  if (resource !== undefined && (typeof resource !== 'string' || !resource.trim()))
    details.push(detail('resource', 'INVALID_VALUE', 'resource phải là chuỗi không rỗng.'));
  if (details.length) return fail(res, 400, 'INVALID_QUERY_PARAMETER', 'Tham số truy vấn không hợp lệ.', details);
  const items = await Permission.find(resource === undefined ? {} : { resource }).sort({ resource: 1, code: 1 });
  res.json({ data: items.map(permissionView), meta: { totalItems: items.length } });
});
module.exports = router;
