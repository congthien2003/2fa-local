# 2FA Local — sidebar project, danh sách project lưu riêng

Trạng thái: chờ người dùng duyệt thiết kế này trước khi lập plan và viết code.

## Mục đích và lý do

Thay mô hình nhóm collapse trong bảng vừa triển khai bằng cấu trúc
tách bạch: project có danh sách lưu riêng (kể cả project chưa có tài
khoản nào), sidebar liệt kê project để chọn, trang chính chỉ hiện
tài khoản của project đang chọn dưới dạng list phẳng như trước khi
có collapse. Quản lý project (thêm, đổi tên, xoá) nằm ở một dialog
riêng, không lẫn vào bảng tài khoản.

## Mục tiêu / ngoài phạm vi / chống mục tiêu

- Mục tiêu: danh sách project lưu riêng và tạo được project rỗng;
  sidebar chọn project + lọc list phẳng ở trang chính; quản lý
  project đầy đủ trong dialog riêng; giữ nguyên hành vi tài khoản
  hiện có (thêm/sửa/xoá, copy OTP, label, chia sẻ/import/export,
  đồng bộ tab).
- Ngoài phạm vi: project thành thực thể có `id` và tài khoản tham
  chiếu bằng `id`; lưu lựa chọn sidebar qua các lần tải lại trang;
  tìm kiếm tài khoản; sắp xếp lại thứ tự project bằng kéo thả.
- Chống mục tiêu: không đổi trường `project` dạng tên trên từng
  tài khoản và không đổi định dạng từng dòng tài khoản trong
  export/link; xoá project không bao giờ xoá tài khoản; không tạo
  hai project trùng tên khác hoa thường; mất danh sách project
  riêng (storage hỏng) không được làm mất tài khoản nào.

## Các hướng đã cân nhắc

1. **Danh sách tên project lưu riêng, tài khoản vẫn gắn bằng tên
   (đã chọn, thay thế quyết định suy-ra-từ-tài-khoản trước đó theo
   yêu cầu của người dùng).** Một key lưu riêng chứa mảng tên
   project; sidebar là hợp của danh sách này với các tên đang có
   trên tài khoản. Đổi tên/xoá project cập nhật hàng loạt tài
   khoản cùng tên. Ưu: tạo được project rỗng, giữ nguyên dữ liệu
   tài khoản hiện tại. Nhược: đổi tên phải sửa hàng loạt tài
   khoản; có hai nơi lưu tên phải giữ nhất quán.
2. **Project suy ra từ tài khoản.** Sidebar và quản lý chỉ đọc các
   tên đang có trên tài khoản; không tạo được project rỗng. Ưu:
   đơn giản nhất, một nguồn dữ liệu. Bị loại vì người dùng yêu cầu
   lưu danh sách project riêng.
3. **Project là thực thể có `id`, tài khoản tham chiếu `id`.**
   Đổi tên sửa đúng một chỗ, nhưng phải chuyển trường `project`
   hiện tại sang `projectId`, sinh danh sách project từ tên cũ khi
   đọc dữ liệu cũ, và đổi format export/link — quá nặng cho quy mô
   app cục bộ tối đa 500 tài khoản. Bị loại.

## Thiết kế đã chốt

### Lưu trữ danh sách project

- Key riêng `2fa-local.projects.v1` chứa JSON mảng tên project,
  ví dụ `["Project A", "Project B"]`. Tên được trim, dài 1–48 ký
  tự, không trùng khi so không phân biệt hoa thường; cách viết hoa
  thường đầu tiên được giữ làm tên hiển thị.
- Đọc danh sách theo kiểu chịu lỗi: JSON hỏng hoặc không phải mảng
  thì coi như danh sách rỗng (sidebar vẫn suy ra được các tên từ
  tài khoản); phần tử không phải chuỗi, rỗng sau trim hoặc dài quá
  48 ký tự bị bỏ qua/cắt như dữ liệu nhập, trùng khác hoa thường
  bị khử. Lỗi này không khóa ghi tài khoản.
- Tài khoản giữ nguyên trường `project` dạng chuỗi như hiện tại.
  Danh sách project trên sidebar là hợp của tên đã lưu và tên suy
  ra từ tài khoản: tên đã lưu xếp theo thứ tự trong danh sách,
  tên chỉ có trên tài khoản nối tiếp theo thứ tự xuất hiện đầu
  tiên; “Chưa phân loại” (tài khoản không có `project`) luôn cuối
  và chỉ hiện khi còn tài khoản như vậy. Project đã lưu nhưng
  chưa có tài khoản hiện với số lượng 0.
- Ghi hai nơi khi đổi tên/xoá project: ghi tài khoản trước, danh
  sách project sau. Nếu ghi danh sách lỗi, tài khoản đã đổi vẫn
  đúng nhờ hợp suy ra từ tài khoản; tên cũ sót lại trong danh
  sách chỉ hiện thành một project rỗng xoá được trong dialog.

### Bố cục và sidebar

- Trang chính thành hai cột trong bề rộng hiện có: sidebar trái
  và panel danh sách bên phải. Sidebar chứa nhãn PROJECTS, nút
  “Quản lý project”, và danh sách nút chọn mục: “Tất cả tài khoản”
  kèm tổng số tài khoản, từng project kèm số lượng tài khoản của
  nó, và “Chưa phân loại” nếu có. Mục đang chọn đánh dấu
  `aria-current`.
- Màn hình hẹp (≤720px): sidebar thành một hàng ngang cuộn được
  nằm trên panel, các mục là chip bấm được; nút quản lý project
  vẫn tới được.
- Lựa chọn sidebar chỉ giữ trong bộ nhớ phiên, mặc định “Tất cả
  tài khoản”. Nếu project đang chọn không còn trong sidebar (bị
  xoá khỏi danh sách ở tab khác và cũng không còn tài khoản nào)
  thì tự về “Tất cả”.

### Trang chính: list phẳng theo mục đang chọn

- Bỏ toàn bộ header nhóm collapse, trạng thái đóng/mở và CSS liên
  quan. Bảng giữ nguyên 5 cột và mọi thao tác từng dòng; chỉ
  render tài khoản của mục đang chọn (“Tất cả” là toàn bộ), theo
  thứ tự hiện tại trong danh sách.
- Chưa có tài khoản nào: giữ nguyên dòng trống hiện tại (“Chưa có
  tài khoản. Bấm Thêm tài khoản để bắt đầu.”) bất kể đang chọn
  mục nào. Đã có tài khoản nhưng project đang chọn còn rỗng: hiện
  dòng “Chưa có tài khoản trong project này. Bấm Thêm tài khoản để
  bắt đầu.”
- Thêm/sửa tài khoản thành công sẽ tự chuyển sidebar sang project
  của tài khoản vừa lưu (kể cả “Chưa phân loại”) để thấy kết quả.
  Đồng bộ từ tab khác (cả key tài khoản lẫn key danh sách project)
  render lại sidebar lẫn danh sách.

### Quản lý project

- Nút “Quản lý project” ở sidebar mở một dialog riêng gồm: form
  thêm project ở trên cùng (ô nhập tên + nút “Thêm project”) và
  danh sách mọi project có tên (kèm số lượng tài khoản, kể cả 0),
  mỗi dòng có nút Đổi tên và Xoá. “Chưa phân loại” không xuất hiện
  ở đây. Thêm project chỉ ghi danh sách project, không tạo tài
  khoản nào.
- Kiểm tra tên dùng chung cho thêm/đổi tên: trim, 1–48 ký tự,
  không trùng với project khác khi so không phân biệt hoa thường
  (đổi khác hoa thường của chính nó thì được). Lỗi báo trong
  dialog và giữ nguyên dữ liệu đang nhập.
- Đổi tên: sửa inline ngay trên dòng (input thay tên, Lưu/Hủy).
  Lưu sẽ cập nhật `project` cho mọi tài khoản thuộc project trong
  một lần ghi tài khoản và thay tên trong danh sách đã lưu (tên
  chỉ suy ra từ tài khoản thì thêm tên mới vào danh sách). Nếu
  project đang chọn ở sidebar thì lựa chọn đi theo tên mới.
- Xoá: xác nhận bằng hộp xác nhận sẵn có của app. Project còn tài
  khoản thì nội dung xác nhận nêu rõ các tài khoản sẽ về “Chưa
  phân loại” chứ không bị xoá; project rỗng thì xoá thẳng khỏi
  danh sách. Mọi tài khoản thuộc project đều được gỡ `project`.
  Project đang chọn bị xoá thì sidebar về “Tất cả”.
- Mọi thao tác ghi (thêm/đổi tên/xoá project) đều đọc lại cả tài
  khoản lẫn danh sách project trước khi ghi như các thao tác
  tài khoản hiện tại, và bị chặn khi ghi tài khoản đang trong
  trạng thái khóa do dữ liệu lỗi. Dialog đang mở lúc tab khác đổi
  dữ liệu: danh sách trong dialog được dựng lại theo dữ liệu mới,
  thao tác đổi tên dở bị huỷ.

### Form tài khoản, nhập/xuất và chia sẻ

- Ô Project trong form thêm/sửa tài khoản gợi ý hợp nhất của danh
  sách đã lưu và tên trên tài khoản, nên chọn được cả project
  rỗng vừa tạo trong dialog quản lý.
- Export (file JSON và link chia sẻ) mang thêm `projects` ở cấp
  trên cùng khi danh sách không rỗng: mảng tên project dạng
  chuỗi. File/link cũ không có `projects` vẫn nhập bình thường
  (tên project đi theo từng tài khoản như hiện tại).
- Nhập: `projects` trong payload được chuẩn hoá như tên project
  (trim, cắt 48 ký tự, bỏ phần tử không phải chuỗi/rỗng, khử trùng
  không phân biệt hoa thường) rồi hợp vào danh sách project hiện
  có — kể cả khi mọi tài khoản trong file đều trùng và không thêm
  được tài khoản nào. `projects` không phải mảng thì bỏ qua phần
  này, tài khoản vẫn nhập như cũ.
- Đếm tổng ở toolbar giữ nguyên là tổng số tài khoản; số theo
  từng mục nằm ở sidebar.

## Để người triển khai quyết

- Module/helper nào ôm danh sách project (đọc/ghi/chuẩn hoá/hợp)
  và helper đổi tên/gỡ project hàng loạt đặt ở đâu; tên hàm và
  message lỗi tiếng Việt cụ thể, miễn bám các message hiện có.
- Markup chi tiết của dòng đổi tên inline, class CSS của sidebar
  và chip ở màn hình hẹp, vị trí nút quản lý trong sidebar.

## Tiêu chí nghiệm thu

1. Tạo một project bằng dialog quản lý khi chưa có tài khoản nào:
   project xuất hiện ở sidebar với số lượng 0, chọn vào trang
   chính hiện dòng trống của project; reload trang project vẫn còn.
2. Mở trang: sidebar hiện “Tất cả tài khoản” kèm tổng số, từng
   project kèm số lượng, “Chưa phân loại” (nếu có); danh sách là
   list phẳng, mặc định toàn bộ tài khoản, không có header collapse.
3. Bấm một project: trang chính chỉ hiện tài khoản của project
   đó; “Tất cả” hiện lại toàn bộ; mục đang chọn được đánh dấu.
4. Đổi tên một project: sidebar, danh sách đã lưu và mọi tài
   khoản của nó mang tên mới, số lượng không đổi; tên trùng khác
   hoa thường bị từ chối trong dialog.
5. Xoá một project đã xác nhận: các tài khoản của nó về “Chưa
   phân loại”, không tài khoản nào bị mất; project biến khỏi
   sidebar; đang chọn nó thì về “Tất cả”.
6. Thêm tài khoản vào project rỗng đã tạo (chọn từ gợi ý) đưa số
   lượng lên 1; thêm/sửa tài khoản thành công tự chuyển sidebar
   sang project của tài khoản đó.
7. Export rồi nhập ở trình duyệt khác (file, JSON dán và link):
   danh sách project — kể cả project rỗng — được mang sang; file
   cũ không có `projects` vẫn nhập bình thường.
8. Đồng bộ tab khác cho cả key tài khoản và key danh sách project
   cập nhật sidebar đúng; dữ liệu cũ chỉ có tài khoản vẫn hiện
   đủ project suy ra từ tài khoản.
