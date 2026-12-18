# 2FA Local

Web tiện ích cho tài khoản test: nhập email và secret key, lưu ngay trong trình duyệt và lấy mã TOTP. Giao diện một trang, danh sách `email | key đầy đủ | OTP | thao tác | label`, bấm mã để copy, có sửa/hủy sửa và xác nhận xóa.

## Yêu cầu

- Khuyến nghị **Node.js 24.15+ trong nhánh 24 LTS**. Các dải được bộ dependencies hiện tại hỗ trợ: `^22.22.2 || ^24.15.0 || >=26.0.0`.
- npm; trình duyệt hiện đại hỗ trợ Web Crypto, localStorage và Clipboard API.
- Dùng HTTPS khi deploy hoặc localhost khi chạy local.

Dependencies được pin trong `package.json` và `package-lock.json`: Vite 8.3.5, TypeScript 7.0.2, Vitest 5.0.5, jsdom 30.1.3, Wrangler 4.152.0, @types/node 26.6.5. Không có runtime dependency.

Trong phiên triển khai ban đầu, máy đang dùng Node 25.9.0 nên npm báo engine warning cho Vitest/jsdom. Hãy chuyển sang Node được hỗ trợ trước khi chạy các bước dưới đây. Phiên cài đặt cũng báo 3 dependency vulnerabilities (2 moderate, 1 high); chưa phân tích audit và không chạy cập nhật tự động.

## Cài và chạy

Chạy tại thư mục project, sau khi chọn đúng phiên bản Node:

```powershell
npm ci
npm run dev
```

Mở địa chỉ localhost Vite in ra. Không cần `.env`, tài khoản đăng nhập hay database. Dừng server bằng Ctrl+C.

## Sử dụng

1. Bấm **Thêm tài khoản** để mở popup. Nhập một email hợp lệ và secret **Base32**, thêm Project tùy chọn (gõ tên mới, chọn một project đã có được gợi ý, hoặc tạo trước một project rỗng trong mục **Quản lý project** ở sidebar) và label tùy chọn (ví dụ `Ví chính`) rồi chọn **Thêm tài khoản**.
2. Key hiển thị đầy đủ. Mã TOTP hiển thị theo dạng `123 456`; bấm để copy `123456`.
3. Bấm icon **bút** để mở popup cập nhật tài khoản, sau đó **Lưu thay đổi** hoặc **Hủy**. Đóng popup bằng nút × hoặc Escape cũng hủy dữ liệu đang nhập và trả focus về nút mở.
4. Bấm icon **thùng rác** và xác nhận để bỏ tài khoản.

Mỗi tài khoản có một label nhập tay, tối đa 48 ký tự và được bỏ khoảng trắng hai đầu. Label hiển thị thành badge cuối dòng, sau icon sửa/xóa; có thể sửa hoặc xóa trong form. Label dài xuống dòng trong badge; không có tooltip khi hover. Dữ liệu cũ không có label vẫn dùng bình thường.

Project cũng tối đa 48 ký tự và được bỏ khoảng trắng hai đầu. Danh sách project được lưu riêng (xem mục Dữ liệu local) nên tạo được cả project chưa có tài khoản nào. Sidebar bên trái liệt kê tổng số tài khoản ở mục đầu tiên, từng project theo dạng hộp thư đến với tên bên trái và ô đếm số tài khoản đẩy sát phải (project rỗng hiện 0), cùng **Chưa phân loại** khi còn tài khoản không gắn project; bấm vào một mục thì danh sách chính chỉ hiện các tài khoản của mục đó dưới dạng phẳng như cũ, mặc định là “Tất cả” và lựa chọn chỉ giữ trong phiên mở trang. Gom nhóm không phân biệt hoa thường. Nút **Quản lý project** trong sidebar mở dialog thêm project mới, đổi tên (mọi tài khoản đi theo tên mới) và xoá project (tài khoản của nó về “Chưa phân loại”, không bị xoá). Trên màn hình hẹp sidebar thành một hàng chip ngang cuộn được nằm trên danh sách.

Giao diện dùng tông ấm minimalist: Be Vietnam Pro cho chữ giao diện, IBM Plex Mono cho OTP/secret, một thang bo góc thống nhất (panel 16px, nút/chip 10px, badge dạng pill) và padding thoáng theo nhịp 4px. Cột mã OTP có bề ngang cố định (chip 118×38px trên desktop) nên không xê dịch khi mã đổi vòng hay nhãn dài ngắn khác nhau. UI có phản hồi hover/focus, highlight tài khoản đang sửa, dấu check sau khi copy thành công và cảnh báo khi mã còn tối đa 5 giây. Hiệu ứng tuân theo cài đặt giảm chuyển động của hệ điều hành.

Secret được bỏ khoảng trắng, chuyển sang chữ hoa và bỏ padding Base32 hợp lệ khi lưu. Cùng email có thể có nhiều key khác nhau; cùng cặp email/key sẽ bị chặn. Tài khoản mới nằm cuối danh sách. Hỗ trợ TOTP HMAC-SHA1, 6 chữ số, chu kỳ 30 giây; chưa nhận QR, `otpauth://`, HOTP hoặc tham số OTP tùy chỉnh.

## Nhập, xuất và chia sẻ

Bấm **Chia sẻ** ở đầu danh sách để mở popup dữ liệu:

- **Tải file JSON** tạo file `2fa-local-YYYY-MM-DD.json`; **Copy JSON** copy cùng nội dung vào clipboard.
- **Copy link chia sẻ** tạo link dạng `…/#import=…` để mở trên máy khác.
- **Nhập** từ file JSON, từ nội dung dán vào ô văn bản, hoặc từ link chia sẻ (dán link vào ô rồi chọn **Nhập từ nội dung**).

File JSON dùng schema riêng, không có `id` của trình duyệt: `{ "app": "2fa-local", "version": 1, "exportedAt": "…", "projects"?: ["Project A"], "accounts": [{ "email", "secret", "label"?, "project"? }] }` — `projects` chỉ xuất hiện khi có danh sách project đã lưu, kể cả project rỗng. Payload dán vào cũng chấp nhận bản backup thô của storage (có `id`); `id` luôn bị bỏ qua và tài khoản nhập được sinh `id` mới.

Quy tắc nhập:

- Luôn **merge**: tài khoản mới được thêm vào cuối danh sách, dữ liệu đang có không bị xóa hay ghi đè. Không có chế độ thay thế toàn bộ.
- Trùng được xác định theo email (không phân biệt hoa thường, đã trim) và secret đã chuẩn hóa; trùng với dữ liệu hiện có hoặc trùng ngay trong file đều bị bỏ qua và đếm riêng.
- Cùng email nhưng secret khác được coi là tài khoản mới, đúng như quy tắc thêm tay.
- Dòng lỗi (email sai, secret không phải Base32) bị bỏ qua và đếm; một file lỗi vài dòng vẫn nhập được các dòng còn lại.
- Label và project dài hơn 48 ký tự bị cắt còn 48 ký tự khi nhập.
- `projects` trong payload được chuẩn hoá (trim, cắt 48 ký tự, bỏ phần tử không phải chuỗi, khử trùng không phân biệt hoa thường) rồi hợp vào danh sách project hiện có — kể cả khi mọi tài khoản trong file đều trùng. `projects` không phải mảng thì bị bỏ qua, tài khoản vẫn nhập bình thường.
- Giới hạn: 256 KB và 200 tài khoản mỗi lần nhập, tối đa 500 tài khoản trên mỗi trình duyệt, payload link tối đa 6000 ký tự. Vượt giới hạn thì báo lỗi và không ghi gì.
- Mọi thao tác ghi đều đọc lại storage trước khi merge; nếu storage đang lỗi hoặc bị khóa thì nhập bị chặn và dữ liệu gốc được giữ nguyên.

Link chia sẻ: phần dữ liệu nằm trong URL fragment (`#import=…`) nên **không được gửi lên Cloudflare hay server nào**. Payload là JSON UTF-8 mã hóa base64url, có tiền tố `1j.` (không nén) hoặc `1z.` (gzip, thường ngắn hơn nhiều: khoảng 330 ký tự cho 20 tài khoản). Khi mở link, app hiện popup xem trước `thêm N · bỏ qua K trùng`; **không tự ghi** cho đến khi bấm **Nhập từ link**. Hash bị xóa khỏi thanh địa chỉ ngay khi trang đọc xong dữ liệu, nên nếu đóng popup trước khi bấm Nhập thì phải mở lại link.

Cảnh báo bảo mật: file JSON và link chia sẻ chứa secret **dạng plaintext**. Việc xóa hash không xóa URL khỏi lịch sử trình duyệt, lịch sử đồng bộ hoặc công cụ đã dùng để gửi link. Không đăng link công khai, không gửi qua kênh không tin cậy, và không dán link vào công cụ ghi log. Link dài trên 2000 ký tự có thể bị ứng dụng chat cắt bớt; khi đó hãy dùng file JSON.

## Các lệnh kiểm tra

Trạng thái kiểm chứng gần nhất (Node 26.13.0, sau khi tinh chỉnh UI minimalist tông ấm, font Be Vietnam Pro/IBM Plex Mono và cột OTP cố định): `npm run typecheck`, `npm run test` (8 file, 163 test) và `npm run build` đều pass. Giao diện trên browser thật, hành vi clipboard/download và Cloudflare runtime **chưa** được kiểm chứng; hãy tự chạy:

```powershell
npm run typecheck
npm run test
npm run build
npm run preview
```

Tests có vectors TOTP chuẩn, Base32 không hợp lệ, dữ liệu storage lỗi, CRUD, lỗi ghi storage/copy và kết quả OTP bất đồng bộ đã cũ. Test vectors chứa secret minh họa công khai, không phải tài khoản thực. Nhóm test mới: `tests/share.test.ts` (format file, parse, merge, giới hạn), `tests/share-url.test.ts` (roundtrip gzip/base64url, chống decompression bomb, giới hạn link; chạy ở môi trường Node nên cần Node 18+ có `CompressionStream`), và phần `share dialog and import` trong `tests/app.test.ts`.

Nếu chỉ cần một nhóm regression tests:

```powershell
npm run test -- tests/totp.test.ts
npm run test -- tests/accounts.test.ts
npm run test -- tests/projects.test.ts
npm run test -- tests/groups.test.ts
npm run test -- tests/app.test.ts
npm run test -- tests/share.test.ts
npm run test -- tests/share-url.test.ts
```

Kiểm tra thủ công trên desktop và viewport khoảng 390px:

- Mở popup thêm/sửa; kiểm tra focus, Tab/Shift+Tab chỉ di chuyển trong popup, Hủy/×/Escape, lưu lỗi giữ dữ liệu và lưu thành công đóng popup. Reload kiểm tra dữ liệu/thứ tự; xóa/hủy bằng icon thùng rác.
- Kiểm tra sidebar theo project: mở trang thấy “Tất cả tài khoản” kèm tổng số và từng project kèm số lượng (kể cả project rỗng 0 tài khoản); bấm từng mục để lọc danh sách (kiểm tra cả bằng bàn phím, mục đang chọn có `aria-current`); thêm/sửa tài khoản xong sidebar tự chuyển sang project của tài khoản đó; ở viewport khoảng 390px sidebar thành hàng chip ngang cuộn được và bảng vẫn cuộn ngang được.
- Kiểm tra dialog **Quản lý project**: thêm project rỗng (tên trùng khác hoa thường bị từ chối), đổi tên (sidebar và mọi tài khoản đi theo tên mới), xoá project còn tài khoản (tài khoản về “Chưa phân loại”, không bị xoá).
- Đối chiếu với authenticator cùng secret; thử copy sát lúc đổi mã và quay lại tab sau một thời gian.
- Mở hai tab cùng origin, sửa ở một tab để thấy tab kia nạp lại và hủy form đang sửa.
- Kiểm tra key không bị cắt, bảng cuộn ngang được; kiểm tra thao tác bàn phím.
- Nếu cần kiểm tra lỗi, chặn clipboard/storage bằng công cụ trình duyệt; không dùng secret thật trong ảnh hoặc log.

Project không cấu hình lint riêng. Không có pre/post script tự chạy build hoặc verify.

## Cloudflare Workers Static Assets

`wrangler.jsonc` phục vụ `dist` trực tiếp, không có Worker xử lý secret hoặc API. Có thể đổi `name` trước lần deploy đầu tiên. Sau khi build, xem bằng runtime Wrangler:

```powershell
npm run build
npm run worker:dev
```

Để publish, tự đăng nhập Cloudflare và deploy:

```powershell
npx wrangler login
npm run build
npm run deploy
```

Script deploy chỉ chạy Wrangler và **không build lại**. Sau mỗi lần sửa code cần build lại trước deploy. Nếu dùng Cloudflare Workers Builds, đặt build command `npm run build` và deploy command `npm run deploy`, với phiên bản Node tương thích.

## Dữ liệu local

- Key lưu trữ: `2fa-local.accounts.v1`, payload `{ "version": 1, "accounts": [{ "id", "email", "secret", "label"?, "project"? }] }`. OTP được tính theo thời gian hiện tại và không lưu vào storage.
- Key danh sách project: `2fa-local.projects.v1`, payload là mảng JSON các tên project (ví dụ `["Project A"]`), kể cả project chưa có tài khoản nào. Key này hỏng hoặc không đúng định dạng thì được coi như danh sách rỗng — sidebar vẫn suy ra được các project từ tài khoản, không mất dữ liệu tài khoản.
- Dữ liệu thuộc từng origin và hồ sơ trình duyệt. `localhost`, Worker URL và custom domain là các kho riêng, kể cả cùng máy. Các thiết bị không đồng bộ; chuyển máy bằng file JSON hoặc link chia sẻ.
- Secret lưu plaintext và hiển thị đầy đủ, phù hợp mục đích test đã chọn. Xóa dữ liệu website sẽ mất tài khoản; hãy xuất file JSON để dự phòng.
- Không gửi email, secret hoặc OTP lên Cloudflare hay dịch vụ bên thứ ba. Đồng hồ thiết bị sai có thể khiến OTP sai; app không đồng bộ giờ từ server.
- Tab khác cùng origin cập nhật sẽ khiến danh sách nạp lại và hủy chế độ sửa. Trường hợp ghi đồng thời dùng cơ chế ghi cuối cùng thắng, không có khóa giao dịch giữa tab.
- Ghi storage lỗi thì thao tác không thành công và giữ nguyên dữ liệu hiện có. Payload lỗi hoặc version chưa hỗ trợ sẽ khóa ghi thay vì tự xóa/ghi đè.

### Khi dữ liệu lỗi

Mở DevTools → Application/Storage → Local Storage → chọn đúng origin. **Sao chép nguyên giá trị** của `2fa-local.accounts.v1` ra file local để giữ bản dự phòng trước khi làm gì khác. File đó có secret; tự giữ ở nơi phù hợp.

Nếu muốn bắt đầu lại, chỉ xóa key `2fa-local.accounts.v1` rồi reload trang. Không xóa toàn bộ storage của domain nếu còn dữ liệu khác cần giữ. App không tự phục hồi hoặc tự reset payload lỗi; khi storage lỗi, cả thao tác thêm/sửa/xóa lẫn nhập từ file/link đều bị chặn cho đến khi xử lý xong.

## Cấu trúc

- `src/totp.ts`: Base32 và TOTP qua Web Crypto.
- `src/accounts.ts`: validation, CRUD và schema localStorage.
- `src/projects.ts`: danh sách project lưu riêng (đọc/ghi/chuẩn hoá/hợp nhất tên).
- `src/groups.ts`: nhóm account theo project cho sidebar (khóa nhóm, tên hiển thị, thứ tự) và thao tác đổi tên/gỡ project hàng loạt.
- `src/share.ts`: format export/import, merge, mã hóa/giải mã link chia sẻ.
- `src/app.ts`: DOM, form, đồng hồ, clipboard, popup chia sẻ và sự kiện tab.
- `src/styles.css`: bố cục đã duyệt, padding gọn và responsive.
- `tests/`: regression tests; `docs/superpowers/`: thiết kế và plan.

## Tham chiếu

- [RFC 6238 — TOTP](https://www.rfc-editor.org/rfc/rfc6238.html)
- [RFC 4648 — Base32](https://www.rfc-editor.org/rfc/rfc4648.html)
- [Vite](https://vite.dev/guide/)
- [Cloudflare Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/get-started/)
