// Khung kiểm tra triển khai. Chưa hiện thực các API RBAC trong đề.
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
require('./models/Permission');
require('./models/Role');
require('./models/User');
const app = express();
const origins = (process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
app.use(cors({ origin: origins, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], allowedHeaders: ['Authorization', 'Content-Type'] }));
app.use(express.json());
app.get('/api/v1/health', (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({ service: 'fullstack-rbac', database: connected ? 'connected' : 'disconnected', stage: 'deployment-starter' });
});
// TODO: đăng ký các route theo đặc tả, sau khi tự hoàn thiện chúng.
const authRouter = require("./routes/auth");

console.log("[DEBUG] Server file:", __filename);
console.log("[DEBUG] Auth file:", require.resolve("./routes/auth"));

console.log("[DEBUG] Auth routes:");

for (const layer of authRouter.stack) {
  if (layer.route) {
    console.log(
      Object.keys(layer.route.methods),
      layer.route.path
    );
  }
}

app.use("/api/v1", authRouter);

console.log("[DEBUG] Auth router registered");
app.use((req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy đường dẫn.' } }));
async function start() {
  try {
    if (!process.env.MONGODB_URI) throw new Error('Thiếu MONGODB_URI');
    await mongoose.connect(process.env.MONGODB_URI);
    app.listen(Number(process.env.PORT || 3001), '0.0.0.0', () => console.log('Máy chủ đã khởi động; MongoDB đã kết nối.'));
  } catch (_) {
    // Không ghi chuỗi kết nối hoặc khóa bí mật ra nhật ký.
    console.error('Không thể khởi động. Kiểm tra cấu hình MongoDB và biến môi trường.');
    process.exitCode = 1;
  }
}
start();
