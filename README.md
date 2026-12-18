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

## Kiểm tra sau khi deploy
- Mở `https://<site>/api/health?deep=1`. Kết quả phải có `"store":"ok"` và `"casOk":true`.
  Nếu `casOk` là `false` hoặc báo lỗi, thư viện lưu dữ liệu đang quá cũ: Netlify → Deploys → Trigger deploy → **Clear cache and deploy site**.
- Phải dùng `@netlify/blobs` bản 10 trở lên (đã ghim `10.7.13` trong `package.json`). Bản 8.x bỏ qua ghi có điều kiện nên khi nhiều người bốc cùng lúc, các lượt bốc ghi đè lẫn nhau và bị mất.

## Bí mật kết quả
- `SHOW_PAIRS = false` trong `netlify/functions/api.mjs`: bảng bên phải chỉ hiện ai đã/chưa bốc, máy chủ không gửi tên người nhận ra ngoài (kể cả khi mở DevTools).
- Xem toàn bộ kết quả chỉ có ở `/#admin` và cần mã quản trị.
