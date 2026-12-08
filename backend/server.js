require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { fail, detail } = require('./utils/http');
const Permission = require('./models/Permission');
const Role = require('./models/Role');
const User = require('./models/User');
const app = express();
const origins = (process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
app.use(cors({
  origin: (origin, cb) => cb(null, !origin || origins.includes(origin)),
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type'], exposedHeaders: ['Location'],
}));
app.use(express.json({ limit: '100kb' }));
app.get('/api/v1/health', (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({ service: 'fullstack-rbac', database: connected ? 'connected' : 'disconnected', stage: 'rbac-backend' });
});
app.use('/api/v1', require('./routes/auth'));
app.use('/api/v1/users', require('./routes/users'));
app.use('/api/v1/roles', require('./routes/roles'));
app.use('/api/v1/permissions', require('./routes/permissions'));
app.use((req, res) => fail(res, 404, 'ENDPOINT_NOT_FOUND', `Không có endpoint ${req.method} ${req.path}.`));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.type === 'entity.parse.failed') return fail(res, 400, 'MALFORMED_JSON', 'Body không phải JSON hợp lệ.');
  if (err.type === 'entity.too.large') return fail(res, 413, 'PAYLOAD_TOO_LARGE', 'Body quá lớn.');
  if (err.name === 'ValidationError') {
    const details = Object.values(err.errors).map(e => detail(e.path, e.kind === 'required' ? 'REQUIRED' : 'INVALID_VALUE', e.message));
    return fail(res, 400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ.', details);
  }
  if (err.code === 11000) {
    if (err.keyPattern?.email) return fail(res, 409, 'EMAIL_ALREADY_EXISTS', 'Email đã được sử dụng.');
    if (err.keyPattern?.code) return fail(res, 409, 'ROLE_CODE_EXISTS', 'Mã vai trò đã tồn tại.');
    return fail(res, 409, 'CONFLICT', 'Dữ liệu bị trùng.');
  }
  console.error('[API error]', err.name, err.code || '');
  return fail(res, 500, 'INTERNAL_ERROR', 'Đã có lỗi phía server. Vui lòng thử lại sau.');
});
async function start() {
  try {
    if (!process.env.MONGODB_URI || !process.env.JWT_SECRET) throw new Error('Thiếu cấu hình');
    const ttl = Number(process.env.ACCESS_TOKEN_TTL || 3600);
    const port = Number(process.env.PORT || 3001);
    if (!Number.isInteger(ttl) || ttl <= 0 || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Cấu hình không hợp lệ');
    await mongoose.connect(process.env.MONGODB_URI);
    await Promise.all([Permission.init(), Role.init(), User.init()]);
    const server = app.listen(port, '0.0.0.0', () => console.log(`Máy chủ đã khởi động; MongoDB đã kết nối. Cổng ${port}.`));
    server.on('error', async err => {
      console.error('Không thể mở cổng:', err.code || err.name);
      await mongoose.disconnect();
      process.exitCode = 1;
    });
  } catch (err) {
    console.error('Không thể khởi động. Kiểm tra MongoDB, JWT_SECRET, PORT và ACCESS_TOKEN_TTL.', err.name);
    await mongoose.disconnect();
    process.exitCode = 1;
  }
}
if (require.main === module) start();
module.exports = app;
