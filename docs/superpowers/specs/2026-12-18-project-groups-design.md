# 2FA Local — gom account theo project

Trạng thái: chờ người dùng duyệt thiết kế này trước khi lập plan và viết code.

## Mục đích và lý do

Hiện mỗi account có một label tự gõ tùy chọn, dùng để ghi chú riêng
(ví dụ `Ví chính`). Nhập lại tên nhóm cho từng account rất mệt và
danh sách phẳng khiến người dùng phải cuộn tìm đúng account của một
project. Thay đổi này gom account theo project trong các nhóm
thu/mở được, để người dùng thấy tên project kèm số lượng, mở đúng
nhóm cần lấy mã OTP.

## Mục tiêu / ngoài phạm vi / chống mục tiêu

- Mục tiêu: nhóm theo project hiện dạng collapse; nhập project cho
  account thứ hai trở đi của cùng project bằng cách chọn gợi ý có
  sẵn thay vì gõ lại; dữ liệu cũ không có project vẫn dùng bình thường.
- Ngoài phạm vi: đổi tên project hàng loạt (đổi từng account trong
  form sửa), tìm kiếm/lọc, kéo thả sắp xếp lại, lưu trạng thái
  đóng/mở qua các lần tải lại trang, tự suy project từ label cũ.
- Chống mục tiêu: không làm mất hay thay đổi ý nghĩa của label hiện
  có; không phá dữ liệu lưu và file/link chia sẻ phiên bản 1 hiện tại;
  không tạo hai nhóm trùng nhau chỉ vì khác hoa thường hay khoảng trắng.

## Các hướng đã cân nhắc

1. **Project là trường riêng, giữ nguyên label (đã chọn).**
   Account thêm `project` tùy chọn; label vẫn là ghi chú riêng của
   từng account. Ưu: đúng nghĩa, không mất label; ô project gợi ý
   project có sẵn giải quyết phần nhập lặp mệt nhất. Nhược: account
   cũ chưa có project nằm ở nhóm “Chưa phân loại” cho tới khi sửa
   từng account một lần.
2. **Project chính là label hiện tại.** Group theo đúng label, đổi
   tên ô nhập thành Project. Ưu: dữ liệu cũ tự thành nhóm ngay.
   Nhược: mất chỗ ghi chú riêng, và `UAT · Ví chính` với
   `UAT · Ví phụ` thành hai project khác nhau. Bị loại.
3. **Lấy phần trước dấu `·` trong label làm project.** Ưu: dữ liệu
   cũ theo convention `Tên project · ghi chú` tự gom được. Nhược:
   label không theo convention sẽ gom sai nhóm. Bị loại.

## Thiết kế đã chốt

### Dữ liệu

- `Account` và `AccountInput` thêm `project?: string` tùy chọn,
  cạnh `label?` hiện có. Schema lưu vẫn `version: 1`; payload cũ
  thiếu `project` đọc bình thường, payload mới chỉ ghi `project`
  khi có giá trị.
- `validateAccount`: trim project, chuỗi rỗng/trống thì bỏ trường,
  dài hơn 48 ký tự báo lỗi field `project` (như label). Storage có
  `project` không phải string bị coi là dữ liệu hỏng và khóa ghi,
  nhất quán với label.
- Xuất và link chia sẻ mang thêm `project` khi có; nhập file/link
  chấp nhận `project`, trim và cắt còn 48 ký tự như label, dòng có
  `project` không phải string bị tính là dòng lỗi. Hạn mức nhập và
  chặn trùng theo email+secret giữ nguyên.

### Form

- Thêm ô **Project · tùy chọn** giữa Secret key và Label, dùng
  `list` trỏ tới một `datalist` gợi ý các project đã có trong danh
  sách (khử trùng không phân biệt hoa thường, giữ cách viết đầu
  tiên). Gõ tên mới vẫn được và tạo project mới. Sửa account điền
  sẵn project hiện tại; xoá sạch ô thì account rời về nhóm chưa
  phân loại.

### Hiển thị nhóm collapse

- Bảng giữ nguyên 5 cột; không thêm cột project. Mỗi nhóm có một
  dòng header trải hết các cột, chứa nút bấm thu/mở
  (`aria-expanded`) với tên nhóm và số lượng kiểu
  `Project A · 3 tài khoản`. Hàng account mang badge label như cũ.
- Khóa nhóm: project đã trim, không phân biệt hoa thường; tên hiển
  thị lấy cách viết của account đầu tiên trong nhóm. Nhóm không có
  project tên là “Chưa phân loại”, luôn xếp cuối. Nhóm có tên xếp
  theo thứ tự project xuất hiện đầu tiên trong danh sách; trong
  nhóm giữ thứ tự account hiện tại.
- Mặc định khi mở trang: nhóm hiển thị đầu tiên mở sẵn, các nhóm
  còn lại đóng. Người dùng đóng/mở bằng tay thì trạng thái đó được
  giữ trong phiên trang (kể cả khi render lại), nhưng không lưu vào
  storage — tải lại trang quay về mặc định trên. Thêm hoặc sửa
  account vào một nhóm sẽ tự mở nhóm đó để thấy kết quả.
- Đếm tổng ở toolbar và trạng thái danh sách rỗng giữ nguyên;
  không có account thì không render header nhóm.
- Kiểm tra xoá account phải so thêm `project` (như đã so với label)
  để phát hiện dữ liệu đổi ở tab khác trong lúc xác nhận.

## Để người triển khai quyết

- Tên class/CSS của header nhóm và mũi tên thu/mở, miễn bám phong
  cách hiện tại và `prefers-reduced-motion`.
- Hàng account của nhóm đóng: ẩn bằng thuộc tính `hidden` hay không
  render, miễn không hiển thị, không nhận focus được và OTP của
  nhóm mở vẫn cập nhật đúng.
- Thời điểm nạp lại `datalist` (mở popup thêm/sửa là đủ) và dọn
  trạng thái đóng/mở của nhóm không còn account nào.

## Tiêu chí nghiệm thu

1. Thêm hai account cùng project (account sau chọn gợi ý có sẵn)
   và một account project khác: list hiện đúng hai nhóm kèm số
   lượng, label từng account giữ nguyên.
2. Mở trang: nhóm đầu mở sẵn, nhóm dưới đóng; bấm header đổi trạng
   thái qua lại và `aria-expanded` phản ánh đúng; tải lại trang về
   mặc định.
3. Account cũ không có project nằm ở “Chưa phân loại” cuối danh
   sách; `UAT` và `uat` vào cùng một nhóm.
4. Sửa project của account chuyển account sang nhóm tương ứng và
   tự mở nhóm đích; xoá sạch project đưa account về chưa phân loại.
5. Roundtrip lưu localStorage, file JSON và link chia sẻ giữ được
   project; dữ liệu cũ thiếu project vẫn nạp bình thường.
6. Lỗi project quá 48 ký tự báo tại ô Project và giữ nguyên dữ
   liệu đang nhập, như các field khác.
