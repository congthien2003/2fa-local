# 2FA Local — tinh chỉnh UI minimalist tông ấm + cột OTP cố định

Trạng thái: chờ người dùng duyệt thiết kế này trước khi lập plan và viết code.

## Mục đích và lý do

Giao diện hiện tại đi đúng hướng nhẹ nhưng viền quá nhạt, màu lạnh
xanh-xám chưa phối hợp thành một hệ, bo góc và padding mỗi chỗ một
kiểu (4px, 6px, 10px, 12px, pill lẫn nhau). Người dùng muốn giữ UI
đơn giản, minimalist như hiện tại nhưng phối màu lại cho có hệ
thống, canh chỉnh padding và border radius đồng nhất — đồng thời
khu vực mã OTP phải cố định vị trí, không xê dịch theo nội dung
xung quanh. Hướng đã chọn qua mockup: **G — tông ấm, bo mềm, thoáng**
cộng rule cột OTP cố định.

## Mục tiêu / ngoài phạm vi / chống mục tiêu

- Mục tiêu: đổi bảng màu sang hệ ấm thống nhất, một thang bo góc
  duy nhất, nhịp padding thoáng và đều; cột OTP khóa cứng kích
  thước/vị trí ở mọi trạng thái.
- Ngoài phạm vi: đổi bố cục sidebar + danh sách phẳng, thêm dark
  mode hay theme mới, thay đổi bất kỳ hành vi, dữ liệu hay luồng
  tương tác nào.
- Chống mục tiêu: không phá kích thước/chuyển động đã có của các
  trạng thái (copy xong, sắp hết hạn, đang sửa); không làm bảng
  vỡ trên màn hình hẹp; hàng/cột không được nhảy vị trí khi mã
  đổi vòng 30 giây.

## Các hướng đã cân nhắc

1. **G — Tông ấm, bo mềm, thoáng (đã chọn).** Nền ấm stone, điểm
   nhấn teal đậm, bo lớn đồng nhất (panel 16px, nút/chip 10px,
   badge pill), padding rộng rãi. Cảm giác mềm, thân thiện. Cặp
   font **J — Be Vietnam Pro + IBM Plex Mono** được chọn sau khi
   thử trực tiếp trên mockup cùng nền G; các cặp Instrument Sans +
   JetBrains Mono và Lora + Public Sans bị loại.
2. **H — Tông lạnh, bo nhỏ, gọn.** Slate lạnh + sky đậm, bo 4–6px,
   padding chặt. Nét kỹ thuật hơn nhưng lạnh và cứng hơn ý muốn.
   Bị loại khi người dùng chọn G.
3. **I — Trung tính đơn sắc, một màu nhấn.** Hầu như chỉ xám đá,
   teal chỉ còn ở nút chính và số OTP. Yên tĩnh nhất nhưng “lạnh”
   về cảm xúc. Bị loại khi người dùng chọn G.

Trước đó người dùng cũng đã loại các hướng đậm (viền cứng tương
phản cao, dark terminal, blueprint) để chốt minimalist, nên các
hướng đó không còn trong bàn.

## Thiết kế đã chốt

### Bảng màu (hệ ấm)

- Nền trang: ấm trắng (`#faf9f7`); panel/sidebar/dialog: trắng.
- Viền thường `#e7e2d9`, viền mạnh hơn (badge, mục đang chọn)
  `#d9d0bf`–`#a7d8c9`; chữ chính `#292524`, chữ phụ `#78716c`.
- Màu nhấn teal đậm `#0f766e` cho nút chính, mục sidebar đang
  chọn, số OTP và các trạng thái tích cực; nền nhấn rất nhạt
  `#ecfdf5`. Màu chức năng giữ nguyên vai trò: lỗi đỏ hiện tại,
  cảnh báo hết hạn vàng/hổ phách hiện tại, copy thành công xanh
  lá/pill hiện tại — chỉ đổi sang sắc ấm tương đương nếu cần khớp
  nền mới.
- Toàn bộ màu gom thành CSS variables ở `:root` để không còn sắc
  xanh-xám rải rác trong hai lớp style hiện tại.

### Bo góc và padding

- Một thang bo góc duy nhất: panel/sidebar/dialog 16px; nút,
  input, chip OTP, mục sidebar 10px; nút icon nhỏ 8px; badge
  label và pill trạng thái dạng pill trọn vẹn. Không còn các mức
  4px/6px/12px lẻ tẻ.
- Nhịp padding thoáng theo thang 4px: panel header và toolbar
  16–20px; hàng bảng 14px dọc × 20px ngang; mục sidebar
  10px × 12px; input cao tối thiểu 42px. Màn hình ≤720px giảm
  padding hàng/sidebar cho vừa, không đổi thang bo góc.

### Chữ

- Toàn bộ giao diện dùng **Be Vietnam Pro** (400 thường, 600
  semibold cho chữ đậm/tiêu đề, 800 cho tiêu đề lớn) với fallback
  `system-ui` khi chưa tải được font.
- Các ngữ cảnh mono hiện có — số OTP, secret key, eyebrow, badge
  label dạng mono — dùng **IBM Plex Mono** (500/700) thay cho
  stack monospace hệ thống, fallback `ui-monospace` như hiện tại.
- Font nạp từ Google Fonts trong `index.html` với
  `display=swap` (Be Vietnam Pro 400;600;800, IBM Plex Mono
  500;700) để tiếng Việt có dấu hiển thị đúng ngay từ đầu. Không
  tự host file font trong bản này.

### Cột OTP cố định vị trí

- Bảng chuyển sang `table-layout: fixed` với `colgroup`: cột Mã
  OTP rộng 150px (desktop), cột thao tác 76px, cột Label 132px;
  email/key chia phần còn lại. Dưới 720px OTP thu còn 128px,
  bảng giữ tối thiểu bề ngang hiện tại và cuộn ngang như bây giờ.
- Chip OTP là một hộp cố định 118×38px (mobile 104×38px) căn giữa
  cột, chữ monospace số bảng (tabular) không đổi bề ngang theo
  từng chữ số: mã thật, “Đang tạo…” và “Lỗi tạo mã” dùng cùng
  hộp (chữ nhỏ hơn khi tải/lỗi nhưng hộp không đổi kích thước);
  dấu ✓ khi copy xong nằm tuyệt đối trong hộp như hiện tại; trạng
  thái sắp hết hạn chỉ đổi màu viền/chữ.
- Nhờ layout cố định, độ dài email, key hay label không còn kéo
  cột OTP xê dịch; sidebar giữ nguyên bề ngang 240px hiện tại.

### Phần giữ nguyên

- Toàn bộ cấu trúc DOM theo id/class mà test và logic đang dùng
  (chỉ thêm `colgroup` vào bảng và class trên chip giữ nguyên),
  mọi hành vi: thêm/sửa/xoá, copy OTP, đếm ngược, dialog, quản lý
  project, chia sẻ/import, đồng bộ tab và responsive hiện tại.

## Để người triển khai quyết

- Giá trị hex cụ thể từng token trong phạm vi bảng trên (đối
  chiếu mockup G đã duyệt), và cách gộp hai lớp style hiện tại về
  variables mà không đổi selector.
- Bề ngang tối thiểu của bảng ở màn hình hẹp và độ rộng cột
  email/key khi `table-layout: fixed` trên các viewport trung gian.

## Tiêu chí nghiệm thu

1. Nhìn tổng thể: nền ấm, viền và chữ theo một hệ màu thống nhất,
   không còn sắc xanh-xám cũ; teal đậm là màu nhấn duy nhất ngoài
   các màu trạng thái.
2. Đo bo góc mọi thành phần (panel, sidebar, dialog, nút, input,
   chip OTP, mục sidebar, badge) đều thuộc thang 16/10/8/pill.
3. Ở cả ba trạng thái mã (có mã, đang tạo, vừa copy/sắp hết hạn),
   hộp OTP đứng đúng một chỗ 118×38px trong cột 150px; nhãn dài
   hay ngắn không làm cột OTP hay nút sửa/xoá dịch chuyển.
4. Toàn bộ test cũ pass không đổi hành vi; chụp màn hình desktop
   và 390px đối chiếu mockup G không vỡ bố cục, bảng vẫn cuộn
   ngang ở màn hình hẹp.
5. Chữ tiếng Việt có dấu hiển thị bằng Be Vietnam Pro (không bị
   fallback font hệ thống khi mạng bình thường), số OTP bằng IBM
   Plex Mono với bề ngang không đổi giữa các trạng thái.
