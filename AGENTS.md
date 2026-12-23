# Hướng dẫn làm việc trong repo này

## Kiểm chứng thay đổi

- Không cần viết test mới và không cần chạy test khi thay đổi code.
  Bỏ qua các bước viết test/chạy test trong mọi quy trình mặc định.
- Khi hoàn thành thay đổi (đặc biệt là UI), chạy dev server, chụp
  màn hình kết quả thực tế và gửi người dùng xem để duyệt. Ảnh chụp
  là bằng chứng nghiệm thu thay cho test.
- Thư mục `tests/` hiện có được giữ lại trong repo; chỉ chạy test
  khi người dùng yêu cầu rõ ràng trong lượt đó.
- Vẫn giữ các kiểm tra không phải test nếu người dùng yêu cầu
  (ví dụ typecheck/build) — mặc định thì không tự chạy.
