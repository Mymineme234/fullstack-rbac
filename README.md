# Backend RBAC — bản cập nhật

Phạm vi: 11 file JavaScript vận hành backend (18 API bắt buộc và API health), dựa trên đặc tả trang 6–14, mã mẫu trang 19–31 và danh sách kiểm thử trang 41–43 của Ex3. Fullstack RBAC - 20261.pdf; đồng thời dựa trên hướng dẫn Markdown của người dùng.

Giữ nguyên package.json, package-lock.json, .env, .env.example, seed.js và seed-data.local.json của dự án đang chạy. Gói không chứa mật khẩu, chuỗi kết nối, khóa JWT hoặc node_modules. Không chạy lại seed.js vì dữ liệu đã được tạo.

## Cách dùng trên Windows

1. Dừng backend (Ctrl+C). Sao lưu hoặc commit mã nguồn hiện có (không commit bí mật).
2. Giải nén ZIP vào thư mục gốc fullstack-rbac, cho phép ghi đè 11 file JS tương ứng.
3. Trong backend, chạy `npm ls express mongoose bcryptjs jsonwebtoken cors dotenv`. Cần Express 5 để tự chuyển lỗi async sang error handler. Nếu Express đang ở 4, chạy `npm install express@5`.
4. Chạy `npm start` trong backend. Giữ cửa sổ này mở.
5. Trong PowerShell thứ hai ở thư mục gốc, chạy `powershell -NoProfile -ExecutionPolicy Bypass -File .\test-backend.ps1` nếu muốn chạy script mà không đổi chính sách của tài khoản; hoặc `./test-backend.ps1` nếu chính sách hiện tại cho phép. Script đọc mật khẩu từ file local, không in token hoặc mật khẩu. Nó không tạo/xóa/đổi vai trò của tài khoản; đăng nhập sẽ cập nhật lastLoginAt.

## Kiểm chứng và giới hạn

- Đã kiểm tra cú pháp 11 file bằng node --check. Chưa chạy tích hợp thực tế với MongoDB và tài khoản của bạn; cần chạy các ca T01–T24 trước khi kết luận hoàn tất.
- Giữ tên trường, URI, quyền, các mã lỗi và biểu diễn JSON theo tài liệu; phần TODO được hiện thực mới, không phải trích nguyên văn toàn bộ.
- Bổ sung nạp Role, kiểm tra kiểu dữ liệu đầu vào, whitelist CORS, giới hạn bcrypt 72 byte, lọc trường trả về và xử lý lỗi JSON chung.
- Các kiểm tra ràng buộc nhiều tài liệu (super-admin cuối cùng, role đang được gán) dùng truy vấn rồi ghi như mã hướng dẫn; chưa bảo đảm tính nguyên tử khi có nhiều yêu cầu đồng thời. Không coi là backend production-ready.
- Đề yêu cầu sinh viên tự hoàn thiện các phần TODO và có thể phải giải thích mã nguồn; hãy đọc, hiểu và kiểm thử từng API trước khi sử dụng trong bài nộp.
