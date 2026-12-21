# wcmbrand-web

Site **wcmbrand.app** (Cloudflare Worker `wcmbrand-web` + static assets + D1 `wcmbrand`).
Sự kiện: Chào mừng cửa hàng WinMart+ thứ 6.000 — 09:00, Thứ Năm 24/12/2026.

| Đường dẫn | Nguồn | Ghi chú |
|---|---|---|
| `/cotmoc6000/` | `index.html` | Thư mời nội bộ |
| `/cm6000dt/` | `index.html` (cùng file) | Thư mời đối tác: JS bật nút "Xác nhận tham dự" trên path này |
| `/cm6000dt/xacnhanthamdu/` | `xacnhanthamdu.html` | Form xác nhận → `POST /cm6000dt/api/rsvp` |
| `/cm6000dt/admin` | `worker/admin.html` | Danh sách + xuất Excel; Basic auth bằng secret `ADMIN_PASSWORD` |

- `worker/index.js`: API, admin, rate limit (`FORM_LIMIT`, `ADMIN_LIMIT`), security headers.
- `worker/schema.sql`: bảng `rsvp_cotmoc6000` (1 dòng / số điện thoại).
- `thiep-moi/`: ảnh thiệp gửi đối tác (QR → `/cm6000dt/`); `card.html` là nguồn, render bằng Chrome headless 1080×1350 @2x.
- `_headers`: cache + security headers cho file tĩnh.

## Deploy

```sh
./deploy.sh          # build dist/ (minify, chỉ copy asset được dùng) + tạo bảng D1 + wrangler deploy
./deploy.sh build    # chỉ build
```

`ADMIN_PASSWORD` đặt trên Dashboard (Workers & Pages → wcmbrand-web → Settings → Variables and Secrets).
Sau khi sửa secret trên Dashboard, **tải lại Dashboard trước khi sửa** hoặc chạy lại `./deploy.sh`, vì tab cũ có thể đưa code cũ trở lại.

## Test local

```sh
./deploy.sh build
npx wrangler d1 execute wcmbrand --local --file worker/schema.sql
npx wrangler dev --port 8787 --ip 127.0.0.1          # cần file .dev.vars: ADMIN_PASSWORD=...
ADMIN_PASSWORD=... node worker/smoke.mjs             # từ chối chạy vào production; chờ 60 s giữa 2 lần chạy (rate limit)
```
