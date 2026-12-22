# wcmbrand-web

Site **wcmbrand.app**: thư mời sự kiện *Chào mừng cửa hàng WinMart+ thứ 6.000* (09:00, Thứ Năm 24/12/2026, WinMart+ S1.05 Vinhomes Smart City, Tây Mỗ, Hà Nội) và form để đối tác xác nhận tham dự. Mỗi số điện thoại được gửi 1 lần và thay đổi tối đa 2 lần.

Chạy trên Cloudflare: 1 Worker (`wcmbrand-web`) gồm file tĩnh, API và CSDL D1 (`wcmbrand`). Không dùng framework, không có bước build ngoài việc minify HTML.

Kiến trúc, luồng dữ liệu và bảo mật: xem [ARCHITECTURE.md](ARCHITECTURE.md).

## Đường dẫn

| URL | Nguồn | Mô tả |
|---|---|---|
| `/cotmoc6000/` | `index.html` | Thư mời nội bộ |
| `/cm6000dt/` | `index.html` (cùng file) | Thư mời đối tác: `deploy.sh` đổi "Anh/Chị" thành "Quý Đối Tác", JS hiện thêm nút "Xác nhận tham dự" trên path này |
| `/cm6000dt/xacnhanthamdu/` | `xacnhanthamdu.html` | Form xác nhận → `POST /cm6000dt/api/rsvp` |
| `/cm6000dt/admin` | `worker/admin.html` | Danh sách phản hồi, số lần sửa, lọc, xóa, xuất CSV (mở bằng Excel). Cần mật khẩu |

## Cấu trúc thư mục

```
index.html            Trang thư mời (HTML + CSS + JS inline, ~209 KB nguồn)
xacnhanthamdu.html    Trang form xác nhận tham dự
assets/               Ảnh KV, logo, og-kv.jpg, file lịch .ics (chỉ file được trang dùng mới được deploy)
_headers              Header cache + bảo mật (CSP, chống iframe, noindex) cho file tĩnh
worker/index.js       Backend: API RSVP (giới hạn 2 lần sửa), trang admin, rate limit, security header, audit log
worker/admin.html     Giao diện admin (được bundle vào Worker, không nằm trong dist/)
worker/schema.sql     Bảng D1 rsvp_cotmoc6000 (cột update_count được deploy.sh bổ sung cho DB cũ)
worker/smoke.mjs      Smoke test (chỉ chạy với môi trường local)
thiep-moi/            Ảnh thiệp gửi đối tác, gồm bản chung "Kính gửi Quý Đối Tác" và bản "Kính gửi Anh" / "Kính gửi Chị" (không deploy). card.html là nguồn, render Chrome headless 1080×1350 @2x; QR → /cm6000dt/
deploy.sh             Build dist/ + tạo/cập nhật bảng D1 + deploy
wrangler.jsonc        Cấu hình Worker: assets, D1, rate limit, custom domain
```

## Yêu cầu

- Node.js (để chạy `npx`: `wrangler@4`, `html-minifier-terser@7`)
- Tài khoản Cloudflare đã đăng nhập Wrangler (`npx wrangler@4 login`) và có quyền với Worker `wcmbrand-web`

## Chạy local

```sh
./deploy.sh build                                  # tạo dist/ + tạo/cập nhật bảng D1 local
echo 'ADMIN_PASSWORD=mat-khau-local' > .dev.vars    # chỉ dùng local, đã gitignore
npx wrangler dev --port 8787 --ip 127.0.0.1
```

Mở http://127.0.0.1:8787/cm6000dt/ và http://127.0.0.1:8787/cm6000dt/admin.

## Test

```sh
ADMIN_PASSWORD=mat-khau-local node worker/smoke.mjs
```

Kiểm tra: validate dữ liệu (kể cả ký tự ẩn, body `null`, sai Content-Type), giới hạn 2 lần sửa, chuẩn hóa số điện thoại, honeypot, xác thực admin, xóa, rate limit, CSP và header chống nhúng iframe. Test ghi rồi xóa dữ liệu thử nên **từ chối chạy với URL production**. Cần chờ 60 giây giữa 2 lần chạy (rate limit).

## Deploy

```sh
./deploy.sh          # build dist/ + tạo/cập nhật bảng D1 remote + wrangler deploy
./deploy.sh build    # build + bảng D1 local, không đụng production
```

Lần deploy đầu sau khi có tính năng giới hạn sửa sẽ thêm cột `update_count` (mặc định 0) vào bảng production. Khách đã gửi từ trước vẫn còn đủ 2 lần sửa. Các lần deploy sau bỏ qua bước này.

Mật khẩu admin là secret `ADMIN_PASSWORD`. Nên dùng chuỗi ngẫu nhiên dài và chỉ chia sẻ cho người cần:

```sh
PW=$(openssl rand -base64 18); echo "$PW"   # lưu vào trình quản lý mật khẩu
printf '%s' "$PW" | npx wrangler@4 secret put ADMIN_PASSWORD; unset PW
```

Có thể đặt trên Cloudflare Dashboard (Workers & Pages → wcmbrand-web → Settings → Variables and Secrets).

> **Lưu ý:** sau khi sửa secret trên Dashboard, hãy tải lại tab Dashboard trước khi sửa tiếp, hoặc chạy lại `./deploy.sh`. Tab mở từ trước lần deploy có thể tạo version mới bằng code cũ (đã xảy ra ngày 21/12/2026).

## Ảnh preview khi chia sẻ link

Cả 3 trang dùng chung `assets/og-kv.jpg` (1080×1080, chỉ có KV). Ảnh vuông để ứng dụng chat cắt thumbnail vuông không bị mất chữ. Tạo lại từ KV gốc trên macOS:

```sh
sips -s format jpeg -s formatOptions 100 -c 1066 1066 --cropOffset 1 72 assets/kv.jpg --out assets/og-kv.jpg
sips -z 1080 1080 -s formatOptions 72 assets/og-kv.jpg
```

Khi thay ảnh, đổi tên file hoặc thêm `?v=N` vào `og:image` trong `index.html` và `xacnhanthamdu.html`, rồi deploy. Telegram còn giữ preview cũ thì gửi link cho `@WebpageBot` để làm mới.

## Thêm chiến dịch mới

Worker này giữ toàn bộ domain gốc `wcmbrand.app`. Chiến dịch mới phải là **một thư mục con trong `dist/` của chính Worker này** (sửa `deploy.sh`), không tạo Worker riêng trên domain gốc.

## Hỗ trợ khách

- Khách đã sửa đủ 2 lần mà cần đổi tiếp: ban tổ chức xóa dòng của khách trong trang admin, sau đó khách gửi lại như lần đầu.
- Nhật ký thao tác admin (xem danh sách, xóa, đăng nhập sai) nằm ở Dashboard → wcmbrand-web → Observability → Logs, lọc theo trường `audit`.

## Sau sự kiện (đề xuất)

D1 đang lưu dữ liệu cá nhân của khách (họ tên, công ty, chức vụ, số điện thoại). Khi không còn cần:

1. Xuất CSV từ trang admin để lưu trữ nội bộ theo quy định.
2. Xóa dữ liệu: `npx wrangler@4 d1 execute wcmbrand --remote --command "DELETE FROM rsvp_cotmoc6000"`
3. Xóa secret: `npx wrangler@4 secret delete ADMIN_PASSWORD` (trang admin sẽ luôn trả 401).
