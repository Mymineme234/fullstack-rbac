# Fullstack RBAC — Khung kiểm tra triển khai

Đây chỉ là khung cấu hình và kiểm tra kết nối, chưa phải bài tập RBAC hoàn chỉnh. Không dùng để báo cáo đã đạt T01–T24.

## Chạy ở máy cá nhân

1. Trong `backend/`, chạy `npm install` (tạo package-lock.json để commit).
2. Sao chép `.env.example` thành `.env`, cấu hình MongoDB Atlas và JWT_SECRET riêng. Không commit `.env`.
3. Chạy `npm start`.
4. Mở `http://localhost:3001/api/v1/health`. HTTP 200 và `database: connected` nghĩa là kết nối được.
5. Mở frontend bằng Live Server (cổng 5500), bấm Kiểm tra kết nối.

## Render

Web Service Node, root directory `backend`, build `npm ci` (sau khi đã commit package-lock.json), start `npm start`. Chọn gói miễn phí nếu có. Cấu hình MONGODB_URI, JWT_SECRET, ACCESS_TOKEN_TTL, CORS_ORIGINS trên dashboard. Health Check Path: `/api/v1/health`. Cấp phép IP outbound của Render ở Atlas.

## Cloudflare Workers

Kết nối cùng repository GitHub, root repo, không có build command, deploy command `npx wrangler deploy`. Chỉ phục vụ thư mục `frontend/`. Bổ sung origin thật của Worker vào CORS_ORIGINS trên Render. Mở frontend trực tuyến, nhập base URL Render có `/api/v1` rồi kiểm tra.

## Phần cần hoàn thiện theo PDF

Models User, Role, Permission; seed; tiện ích HTTP; xác thực và phân quyền; 18 API; React; 24 trường hợp kiểm thử; báo cáo và minh chứng thật. Không thêm dữ liệu bí mật vào kho công khai.
