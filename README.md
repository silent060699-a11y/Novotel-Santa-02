# Secret Santa 2026 – Novotel Saigon Centre

## Đưa lên Netlify (cách chắc ăn: qua GitHub)
1. Tạo repo mới trên GitHub, tải toàn bộ thư mục này lên (giữ nguyên cấu trúc).
2. Vào app.netlify.com → Add new site → Import an existing project → chọn repo đó.
3. Build settings: để trống lệnh build, Publish directory = `public` (đã có sẵn trong netlify.toml). Bấm Deploy.
4. Site configuration → Environment variables → thêm `ADMIN_KEY` = một mật khẩu bạn tự đặt (dùng để đặt lại dữ liệu). Deploy lại sau khi thêm.
5. Mở địa chỉ `xxx.netlify.app`, vào `/#poster` để lấy poster có mã QR. Muốn đổi tên miền: Domain management → Options → Edit site name.

## Quản trị
- Mở `https://<site>/#admin` sẽ hiện nút "Đặt lại toàn bộ" (cần ADMIN_KEY). Hãy bấm trước khi mọi người chơi thật để xóa dữ liệu thử.
- Danh sách người chơi nằm ở đầu file `netlify/functions/api.mjs`. Không đổi sau khi đã có người bốc.
