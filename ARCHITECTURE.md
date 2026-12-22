# Kiến trúc wcmbrand-web

Cập nhật: 22/12/2026. Mô tả theo mã nguồn hiện tại. Thông số rate limit thực tế lấy từ lần kiểm thử trên production ngày 21/12/2026; header production kiểm tra ngày 22/12/2026.

## 1. Tổng quan dự án

| Mục | Nội dung |
|---|---|
| Mục đích | Thư mời online sự kiện *Chào mừng cửa hàng WinMart+ thứ 6.000* và thu thập xác nhận tham dự của đối tác |
| Thời điểm sự kiện | 09:00, Thứ Năm 24/12/2026 (UTC+7) |
| Người dùng | Khách nội bộ (xem thư mời), đối tác (xem thư mời + gửi xác nhận), ban tổ chức (xem/xuất/xóa danh sách) |
| Quy tắc nghiệp vụ | Mỗi số điện thoại là một khách: gửi 1 lần, **thay đổi tối đa 2 lần** |
| Hạ tầng | Cloudflare Workers + Workers Static Assets + D1 (SQLite) + Workers Rate Limiting + Workers Logs |
| Domain | `wcmbrand.app` (Workers Custom Domain, Cloudflare tự quản lý DNS và chứng chỉ TLS) |
| Mã nguồn | Repo GitHub công khai (từ 22/12/2026), gốc tại thư mục này |

Nguyên tắc thiết kế: **ít thành phần nhất có thể**. Không framework, không bundler, không thư viện JS phía client, không dependency trong `package.json`, không JavaScript của bên thứ ba. Mỗi trang là một file HTML tự chứa (CSS + JS inline); backend là một file JS (~170 dòng).

## 2. Sơ đồ tổng thể

```
                         ┌──────────────────────── Cloudflare (wcmbrand.app) ────────────────────────┐
                         │                                                                           │
 Trình duyệt ──HTTPS──▶  │  Static Assets (dist/)  ── khớp file? ──▶ trả file + header từ _headers  │
                         │          │                                    (CSP, noindex, chống iframe)│
                         │          └── không khớp ──▶ Worker wcmbrand-web (worker/index.js)         │
                         │                                  │                                        │
                         │                                  ├─ POST /cm6000dt/api/rsvp ─┐             │
                         │                                  ├─ /cm6000dt/admin[...] ────┼─▶ D1 wcmbrand│
                         │                                  │        (Basic auth)       │  rsvp_cotmoc6000
                         │                                  ├─ Rate limit FORM_LIMIT / ADMIN_LIMIT    │
                         │                                  ├─ Audit log ─▶ Workers Logs              │
                         │                                  └─ mọi path khác → 404                    │
                         └───────────────────────────────────────────────────────────────────────────┘

 Bên thứ ba (trình duyệt gọi trực tiếp, chỉ CSS/font/ảnh): Google Fonts, ô bản đồ Google (dự phòng ArcGIS).
 Link mở tab mới: Google Calendar, Google Maps.
```

Static Assets được phục vụ **trước** Worker (không bật `run_worker_first`), nên Worker chỉ chạy cho các request không khớp file tĩnh. Cấu hình `html_handling: auto-trailing-slash` chuyển `/cotmoc6000` → `/cotmoc6000/` để đường dẫn tương đối `assets/...` hoạt động.

## 3. Front end

### 3.1. Các trang

| File nguồn | Deploy ra | Vai trò |
|---|---|---|
| `index.html` | `dist/cotmoc6000/index.html`, `dist/cm6000dt/index.html` | Thư mời. Hai bản giống nhau, chỉ khác `og:url` (thay bằng `sed` lúc build) |
| `xacnhanthamdu.html` | `dist/cm6000dt/xacnhanthamdu/index.html` | Form xác nhận tham dự |
| `worker/admin.html` | Bundle vào Worker (module Text), không có trong `dist/` | Trang quản trị |
| `thiep-moi/card.html` | Không deploy | Nguồn ảnh thiệp gửi đối tác, render bằng Chrome headless |

**Phân biệt nội bộ / đối tác:** một script trong `<head>` thêm class `html.partner` khi path bắt đầu bằng `/cm6000dt`. CSS ẩn/hiện các phần tử `.partner-only` / `.internal-only` (nút "Xác nhận tham dự"). Đây là phân biệt **giao diện**, không phải phân quyền.

**Ảnh preview (Open Graph):** cả 3 trang tĩnh trỏ `og:image` tới `https://wcmbrand.app/cotmoc6000/assets/og-kv.jpg` (1080×1080, cắt từ phần trên của `assets/kv.jpg`, chỉ có KV). Ảnh ngang `og.jpg` trước đây ghép KV với chữ nên bị cắt sai khi ứng dụng chat hiển thị thumbnail vuông; file này không còn được trang nào dùng và không được deploy.

### 3.2. Trang thư mời (`index.html`)

JS thuần trong một IIFE, gồm:

1. **Đếm ngược** tới `2026-12-24T09:00:00+07:00`; hết giờ thì thay bằng thông báo "Sự kiện đã bắt đầu".
2. **Thêm vào lịch:** dropdown gồm link Google Calendar và file `assets/su-kien-winmart-6000.ics`; đóng khi click ra ngoài hoặc nhấn Escape.
3. **Hiệu ứng cuộn:** `IntersectionObserver` hiện dần các khối `.reveal`, đếm số tăng dần (định dạng `vi-VN`).
4. **Tối ưu hiệu năng:** tạm dừng animation CSS của section ngoài màn hình (`.is-offscreen`); bản đồ chỉ tải ô khi còn cách viewport 800 px; canvas pháo hoa giảm độ phân giải (DPR ≤ 1,5) và ~70% số hạt trên màn hình < 960 px.
5. **Bản đồ địa điểm tự viết:** chiếu Web Mercator, kéo để di chuyển (Pointer Events, chạy cả chuột và cảm ứng), zoom 14–18, giới hạn vùng kéo quanh địa điểm. Ô bản đồ lấy từ `mt{0-3}.google.com`, lỗi thì chuyển sang ArcGIS World Street Map; ảnh gửi với `referrerPolicy = no-referrer`.
6. **Pháo hoa trên canvas** ở phần hero, chỉ chạy khi hero trong màn hình.
7. **Hiệu ứng spotlight/parallax** chỉ bật khi có chuột (`pointer: fine`).

**Khả năng truy cập:** tôn trọng `prefers-reduced-motion` (tắt pháo hoa, parallax, hiện ngay nội dung), dropdown điều khiển được bằng bàn phím.

**Font:** Be Vietnam Pro từ Google Fonts, tải bất đồng bộ (`preload` + `onload`), có `<noscript>` dự phòng.

### 3.3. Trang xác nhận (`xacnhanthamdu.html`)

- Trường: `attending` (radio `yes`/`no`), `name`, `company`, `title`, `phone`, và `website` (honeypot, ẩn, `tabindex=-1`).
- Đầu form thông báo trước: "Sau khi gửi, Quý Đối Tác có thể thay đổi phản hồi tối đa 2 lần."
- Validate phía client: bắt buộc chọn tham dự, các trường không rỗng, số điện thoại đúng mẫu; đánh dấu `aria-invalid` và focus vào trường lỗi đầu tiên.
- Gửi `fetch POST` JSON tới `/cm6000dt/api/rsvp`; phân biệt lỗi mạng (`TypeError`) với lỗi máy chủ trả về.
- Thành công: hiển thị lời cảm ơn theo lựa chọn và số lần còn được thay đổi (`updatesLeft` từ API). Hết lượt thì báo "Phản hồi đã được chốt" và ẩn nút "Thay đổi phản hồi".
- Gửi khi đã hết lượt: máy chủ trả 409, form hiển thị thông báo và giữ nguyên phản hồi cũ.
- Validate phía client chỉ để trải nghiệm; **máy chủ validate lại toàn bộ**.

### 3.4. Trang admin (`worker/admin.html`)

- Tải `GET /cm6000dt/admin/list.json`, hiển thị thống kê (tổng / tham dự / không tham dự), tìm kiếm, lọc, cột **Lần sửa** (`0/2`…`2/2`).
- Xóa từng dòng (`DELETE /cm6000dt/admin/rsvp/:id`) có hộp xác nhận. Xóa dòng cũng là cách cho khách đã hết lượt gửi lại từ đầu.
- Xuất CSV cho Excel: UTF-8 BOM (giữ dấu tiếng Việt), số điện thoại dạng `="0912…"` (giữ số 0 đầu), có cột số lần sửa, chống CSV/formula injection.
- Hiển thị thời gian theo giờ Việt Nam, định dạng DD/MM/YYYY HH:mm.
- Toàn bộ dữ liệu đưa vào DOM bằng `textContent` / `insertCell`, không dùng `innerHTML`.

## 4. Backend

### 4.1. Worker (`worker/index.js`)

Thứ tự xử lý một request tới Worker:

1. Path không phải `/cm6000dt/api/rsvp` hoặc `/cm6000dt/admin*` → **404**.
2. Kết nối HTTP thường (`request.cf.tlsVersion === ''`) → **308** sang HTTPS.
3. **API:** sai method → 405; `Content-Type` không phải `application/json` → 415; vượt `FORM_LIMIT` → 429; còn lại → `submit()`.
4. **Admin:** vượt `ADMIN_LIMIT` → 429 (kiểm tra *trước* mật khẩu); sai/thiếu mật khẩu → 401 (ghi audit nếu có gửi mật khẩu); đúng → trả JSON, xóa, hoặc HTML admin.
5. Mọi response được gắn thêm `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, `X-Robots-Tag: noindex` và CSP chặt (mục 5.1).

### 4.2. API

| Method + path | Xác thực | Request | Response |
|---|---|---|---|
| `POST /cm6000dt/api/rsvp` | Không | `Content-Type: application/json`, body `{name, company, title, phone, attending: "yes"\|"no", website}` | `200 {ok:true, updatesLeft}` · `400 {error}` · `405` · `409 {error}` (hết lượt sửa) · `415` · `429` |
| `GET /cm6000dt/admin` | Basic | – | HTML trang admin · `401` · `429` |
| `GET /cm6000dt/admin/list.json` | Basic | – | `200 [ {id, name, company, title, phone, attending, update_count, created_at, updated_at} ]` |
| `DELETE /cm6000dt/admin/rsvp/:id` | Basic | – | `200 {ok:true}` |

Mọi response JSON/admin có `Cache-Control: no-store`. Thông báo lỗi bằng tiếng Việt, hiển thị trực tiếp cho người dùng.

**Xử lý dữ liệu trong `submit()`:**

- Body không phải object JSON (ví dụ `null`, số, chuỗi) → 400.
- Honeypot `website` có giá trị → trả `200 {ok:true}` nhưng **không lưu** (bot không biết bị chặn).
- Chuẩn hóa chuỗi: ký tự điều khiển/định dạng vô hình (NUL, đảo chiều văn bản, zero-width…) và khoảng trắng liên tiếp thành một dấu cách; cắt độ dài tối đa (`name` 120, `company` 160, `title` 120 ký tự). Trường chỉ có ký tự vô hình coi như rỗng.
- Chuẩn hóa số điện thoại (`normalizePhone`): bỏ khoảng trắng, `.`, `-`, `()`; `+84…`/`84…` → `0…`. Hợp lệ khi là `0` + 9–10 chữ số, hoặc số quốc tế `+` + 8–15 chữ số.
- `attending`: chỉ chấp nhận `"yes"` (1) hoặc `"no"` (0).

**Giới hạn thay đổi (`MAX_UPDATES = 2`):** một câu lệnh SQL nguyên tử duy nhất:

```sql
INSERT INTO rsvp_cotmoc6000 (...) VALUES (...)
ON CONFLICT(phone) DO UPDATE SET ..., update_count = update_count + 1
WHERE update_count < 2
RETURNING update_count
```

- Số mới → thêm dòng, `update_count = 0`, trả `updatesLeft = 2`.
- Số đã có và còn lượt → cập nhật, tăng `update_count`, trả số lượt còn lại.
- Số đã có và hết lượt → không cập nhật, không có dòng trả về → **409**.

Vì kiểm tra và ghi nằm trong cùng một câu lệnh, hai request gửi đồng thời không thể cùng vượt giới hạn. Gửi lại nội dung y hệt vẫn tính là một lần thay đổi (nút gửi bị khóa trong lúc chờ phản hồi nên không tính trùng do bấm 2 lần).

### 4.3. Dữ liệu (D1)

Bảng `rsvp_cotmoc6000` (`worker/schema.sql`):

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `id` | INTEGER | PK, tự tăng |
| `phone` | TEXT | NOT NULL, **UNIQUE** (định danh khách) |
| `name`, `company`, `title` | TEXT | NOT NULL |
| `attending` | INTEGER | NOT NULL, CHECK IN (0, 1) |
| `update_count` | INTEGER | NOT NULL, mặc định 0; số lần đã thay đổi sau lần gửi đầu |
| `created_at`, `updated_at` | TEXT | NOT NULL, mặc định `datetime('now')` (UTC) |

Mọi truy vấn dùng tham số bind (`?1…?5`).

**Migration:** `CREATE TABLE IF NOT EXISTS` không thêm cột cho bảng đã có, và SQLite không có `ADD COLUMN IF NOT EXISTS`. Vì vậy `deploy.sh` chạy thêm `ALTER TABLE … ADD COLUMN update_count …` và chỉ bỏ qua đúng lỗi `duplicate column`; mọi lỗi khác (mất mạng, hết quyền…) vẫn dừng deploy.

### 4.4. Cấu hình (`wrangler.jsonc`)

| Binding / mục | Loại | Giá trị |
|---|---|---|
| `DB` | D1 | database `wcmbrand` |
| `FORM_LIMIT` | Rate limit | 10 request / 60 s / IP |
| `ADMIN_LIMIT` | Rate limit | 30 request / 60 s / IP |
| `ADMIN_PASSWORD` | Secret | Đặt bằng `wrangler secret put` hoặc trên Dashboard; local dùng `.dev.vars` |
| `observability` | Workers Logs | Bật để giữ audit log; **tắt invocation log** để không ghi header request (có chứa mật khẩu Basic) |

### 4.5. Build và deploy (`deploy.sh`)

1. Xóa và tạo lại `dist/`.
2. Minify HTML (`html-minifier-terser@7`, giữ nguyên file nguồn dễ đọc).
3. Tạo bản `cm6000dt` từ bản `cotmoc6000`, thay `og:url`.
4. Chỉ copy các file trong `assets/` mà HTML có tham chiếu (grep `assets/...`).
5. Copy `_headers`.
6. Tạo/cập nhật bảng D1: `--local` khi chạy `./deploy.sh build`, `--remote` khi deploy (mục 4.3).
7. `wrangler@4 deploy` (chỉ khi không có tham số `build`).

### 4.6. Kiểm thử

| Kiểm thử | Phạm vi |
|---|---|
| `worker/smoke.mjs` (chạy với `wrangler dev`) | Content-Type, body `null`, số điện thoại sai, thiếu lựa chọn, trường chỉ có ký tự vô hình, gửi lần đầu + 2 lần sửa + lần thứ 3 bị 409, câu trả lời được giữ, honeypot, xác thực admin, xóa, rate limit, CSP admin và trang tĩnh |
| Kiểm tra thủ công ngày 22/12/2026 bằng Chrome headless (DevTools Protocol) | Local: 4 trang 0 vi phạm CSP; font, ảnh và toàn bộ ô bản đồ tải được; luồng form hiển thị đúng 2 → 1 → hết lượt → 409. Production: phát hiện CSP chặn beacon Web Analytics do Cloudflare chèn ở edge (local không có), đã bổ sung domain và kiểm tra lại |

## 5. Bảo mật

### 5.1. Các biện pháp đang có

| Rủi ro | Biện pháp | Vị trí |
|---|---|---|
| Nghe lén / sửa dữ liệu trên đường truyền | TLD `.app` nằm trong danh sách HSTS preload nên trình duyệt luôn dùng HTTPS; Cloudflare chuyển HTTP → HTTPS (301), Worker trả thêm 308 nếu request HTTP lọt vào | Domain, `worker/index.js` |
| SQL injection | Truy vấn tham số hóa, không nối chuỗi SQL | `worker/index.js` |
| Dữ liệu rác / quá dài / ký tự ẩn | Validate, loại ký tự điều khiển/định dạng, cắt độ dài phía server; CHECK constraint trong DB | `submit()`, `schema.sql` |
| Request sai dạng làm Worker lỗi 500 | Body không phải object → 400 | `submit()` |
| Sửa câu trả lời không giới hạn | Tối đa 2 lần/số điện thoại, kiểm tra nguyên tử trong SQL | `submit()` |
| Bot spam form | Honeypot + rate limit 10/phút/IP | `submit()`, `FORM_LIMIT` |
| Trang khác gửi form thay khách (CSRF) | API chỉ nhận `application/json`: `<form>` của trang khác không gửi được; `fetch` từ trang khác cần preflight CORS mà Worker không cấp | `route()` |
| Đoán mật khẩu admin | Rate limit 30/phút/IP, kiểm tra trước bước xác thực; ghi audit khi đăng nhập sai | `ADMIN_LIMIT`, `audit()` |
| Timing attack khi so mật khẩu | Băm SHA-256 cả hai phía rồi `crypto.subtle.timingSafeEqual` | `authorized()` |
| Quên đặt mật khẩu | Thiếu `ADMIN_PASSWORD` → luôn từ chối (fail closed) | `authorized()` |
| Không truy vết được thao tác admin | Audit log (IP, hành động, id; không ghi dữ liệu khách) cho xem danh sách, xóa, đăng nhập sai | `audit()`, Workers Logs |
| Lộ mật khẩu admin qua log | Tắt invocation log của Workers Logs | `wrangler.jsonc` |
| XSS ở trang admin (dữ liệu do khách nhập) | Render bằng `textContent`; CSP `default-src 'none'`, chỉ cho `connect-src 'self'` | `admin.html`, Worker |
| XSS / nạp tài nguyên lạ ở trang tĩnh | CSP: chỉ cho script cùng origin + inline + beacon Cloudflare Web Analytics (Cloudflare tự chèn vào trang), style/font Google Fonts, ảnh cùng origin + máy chủ ô bản đồ, `connect-src` cùng origin + Cloudflare Insights, `object-src 'none'`, `base-uri 'none'` | `_headers` |
| CSV/formula injection khi mở bằng Excel | Thêm `'` trước ô bắt đầu bằng `= + - @ tab CR`, escape dấu `"` | `admin.html` |
| Clickjacking | `X-Frame-Options: DENY` + CSP `frame-ancestors 'none'` cho mọi trang | `_headers`, Worker |
| MIME sniffing | `X-Content-Type-Options: nosniff` toàn site | `_headers`, Worker |
| Lộ URL nội bộ qua Referer | `Referrer-Policy` (`strict-origin-when-cross-origin` cho file tĩnh, `same-origin` cho Worker); ô bản đồ `no-referrer` | `_headers`, Worker, `index.html` |
| Thư mời/form xuất hiện trên công cụ tìm kiếm | `X-Robots-Tag: noindex` toàn site (link preview Zalo/Facebook vẫn hoạt động) | `_headers`, Worker |
| Cache dữ liệu nhạy cảm | `Cache-Control: no-store` cho API/admin | Worker |
| Lộ secret / dữ liệu thử qua git | `.dev.vars` (quyền 600), `.wrangler/`, `dist/` trong `.gitignore`; đã kiểm tra toàn bộ lịch sử git không chứa `.dev.vars`, mật khẩu hay dữ liệu khách trước khi mở công khai repo (22/12/2026). Repo công khai nên không commit secret, file CSV xuất từ admin hay dữ liệu khách | `.gitignore` |
| Test ghi nhầm vào production | `smoke.mjs` từ chối chạy khi URL chứa `wcmbrand.app` | `worker/smoke.mjs` |

`database_id` trong `wrangler.jsonc` không phải secret (cần quyền tài khoản Cloudflare mới dùng được).

### 5.2. Xác thực admin

- HTTP Basic Auth, **một mật khẩu chung**, tên đăng nhập bất kỳ. Nên dùng chuỗi ngẫu nhiên ≥ 24 ký tự (lệnh tạo trong README).
- Trình duyệt tự lưu thông tin đăng nhập đến khi đóng trình duyệt; không có nút đăng xuất. Dùng máy chung thì đóng hẳn trình duyệt sau khi xem.
- Audit log ghi IP và hành động nhưng không phân biệt được người, vì mọi người dùng chung một mật khẩu.

### 5.3. Rate limit: giới hạn đã biết

Binding Rate Limiting của Workers đếm **theo từng máy chủ/địa điểm Cloudflare và đồng bộ trễ**. Kiểm thử ngày 21/12/2026: chặn được sau ~10 request trên cùng một kết nối keep-alive, nhưng 85 request liên tiếp mở kết nối mới đều lọt. Vì vậy rate limit này chỉ chặn được spam đơn giản, **không chống được tấn công có chủ đích**. Nhiều người cùng mạng văn phòng (chung IP NAT) dùng chung hạn mức.

### 5.4. Rà soát ngày 22/12/2026

Đã rà soát mã nguồn, header production, lịch sử git và trạng thái repo. Đã xử lý trong mã nguồn:

| # | Phát hiện | Mức | Xử lý |
|---|---|---|---|
| 1 | Body JSON `null` làm Worker lỗi 500 (`null.website`) | Thấp | Trả 400 |
| 2 | Không giới hạn số lần sửa: ai biết số điện thoại có thể ghi đè câu trả lời vô hạn lần | Trung bình | Tối đa 2 lần, nguyên tử trong SQL |
| 3 | Không có audit log thao tác admin | Trung bình | `audit()` + Workers Logs (tắt invocation log) |
| 4 | Ký tự vô hình/đảo chiều được lưu, có thể giả mạo hiển thị trong admin; trường chỉ có ký tự vô hình vẫn hợp lệ | Thấp | Loại ở server |
| 5 | Chưa có CSP | Thấp | CSP cho trang tĩnh và admin; đã kiểm tra 0 vi phạm trên cả 4 trang |
| 6 | API nhận mọi Content-Type (trang khác gửi được `text/plain`) | Thấp | Chỉ nhận `application/json` (415) |
| 7 | Trang thư mời nhúng iframe được, không có `noindex` | Thấp | `X-Frame-Options`, `frame-ancestors`, `X-Robots-Tag` toàn site |

### 5.5. Rủi ro còn lại

Các mục dưới đây không xử lý hết được bằng mã nguồn, hoặc cần quyết định/thao tác trên Dashboard của chủ dự án.

| # | Rủi ro | Mức | Hiện trạng | Hướng xử lý tiếp |
|---|---|---|---|---|
| 1 | Không xác minh chủ số điện thoại: người biết số của khách có thể gửi trước hoặc dùng hết 2 lượt sửa của khách. Hai người dùng chung một số (ví dụ thư ký đăng ký cho 2 lãnh đạo) thì người sau ghi đè người trước | Trung bình | Tối đa 2 lượt sửa; admin thấy số lần sửa và có thể xóa dòng để khách gửi lại | Mã mời riêng cho từng khách hoặc OTP. Không kịp triển khai trước 24/12 vì thiệp đã gửi chung một QR |
| 2 | Rate limit không chặn được bot phân tán hoặc mở kết nối mới (mục 5.3) | Trung bình | Honeypot + rate limit | Tạo widget Cloudflare Turnstile trên Dashboard (cần site key + secret) để thêm vào form; và/hoặc 1 rule WAF Rate Limiting (gói Free: 1 rule, theo IP, chu kỳ 10 s) |
| 3 | Mật khẩu admin dùng chung, không phân biệt người | Trung bình | Mật khẩu mạnh + rate limit + audit log theo IP | Cloudflare Access (đăng nhập bằng email công ty, gói Free tối đa 50 người dùng) đặt trước `/cm6000dt/admin*` |
| 4 | Dữ liệu cá nhân (họ tên, công ty, chức vụ, SĐT) lưu không thời hạn | Trung bình | Có quy trình xóa trong README | Chủ dự án chốt ngày xóa; bộ phận pháp chế xác nhận nội dung thông báo/đồng ý xử lý dữ liệu cá nhân trên form theo quy định hiện hành |
| 5 | Ô bản đồ lấy trực tiếp từ máy chủ ô của Google (không qua Maps API chính thức); Google Fonts và máy chủ bản đồ nhận IP người xem | Thấp (pháp lý) | Có ghi công "Google Maps" trên bản đồ | Kiểm tra điều khoản Google Maps; phương án thay: ảnh bản đồ tĩnh tự host + link Google Maps, tự host font |
| 6 | CSP trang tĩnh còn `'unsafe-inline'` cho script (script inline + `onload` của font, nội dung đổi khi minify) | Thấp | Trang tĩnh không hiển thị dữ liệu người dùng nhập | Tính hash script sau bước minify trong `deploy.sh` nếu sau này trang hiển thị dữ liệu người dùng |
| 7 | Không gửi header `Strict-Transport-Security` | Rất thấp | `.app` đã nằm trong HSTS preload của trình duyệt | Không cần xử lý |

## 6. Vận hành

- **Theo dõi:** Cloudflare Dashboard → Workers & Pages → `wcmbrand-web` (Metrics, Observability/Logs; audit log lọc theo trường `audit`). D1 xem trong mục Storage & Databases.
- **Khách hết lượt sửa nhưng cần đổi:** xóa dòng của khách trong trang admin, khách gửi lại từ đầu.
- **Đổi mật khẩu admin:** `wrangler secret put ADMIN_PASSWORD` (lệnh tạo mật khẩu ngẫu nhiên trong README), có hiệu lực ngay, không cần deploy lại.
- **Sửa secret trên Dashboard:** tải lại tab Dashboard trước khi sửa, sau đó kiểm tra lại các endpoint (tab cũ có thể tạo version bằng code cũ).
- **Khôi phục dữ liệu bị xóa nhầm:** D1 Time Travel (`wrangler d1 time-travel`) khôi phục DB về một thời điểm trước đó; thời hạn lưu tùy gói Cloudflare.
- **Link preview trong ứng dụng chat bị cache:** đổi tên file ảnh hoặc thêm `?v=N` vào `og:image` rồi deploy; với Telegram, gửi link cho `@WebpageBot` để làm mới, sau đó chia sẻ lại.
- **Chiến dịch mới trên `wcmbrand.app`:** thêm thư mục con vào `dist/` của Worker này; Worker khác gắn vào domain gốc sẽ chiếm toàn bộ domain.
