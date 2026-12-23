# UI Minimalist Warm Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:writing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tinh chỉnh toàn bộ giao diện sang hệ minimalist tông ấm G đã duyệt (Be Vietnam Pro + IBM Plex Mono, một thang bo góc, padding thoáng theo nhịp 4px) và khóa cứng cột OTP ở vị trí cố định.

**Architecture:** Chỉ sửa `index.html` (nạp Google Fonts), `src/styles.css` (hai lớp style hiện tại gộp dần về CSS variables cho màu/bo góc/font, không đổi selector), và một điểm markup trong `src/app.ts` (thêm `colgroup` + class cho cột OTP). Không thay đổi logic, cấu trúc DOM theo id/class hiện hữu hay hành vi nào.

**Tech Stack:** TypeScript thuần, CSS thuần, Vite, Vitest + jsdom. Font nạp từ Google Fonts với `display=swap`, fallback font hệ thống.

**Spec:** `docs/superpowers/specs/2026-12-18-ui-minimalist-warm-design.md`

## Global Constraints

- Bảng màu ấm: nền trang `#faf9f7`, panel trắng, viền thường `#e7e2d9`, viền mạnh `#d9d0bf`, chữ `#292524`, chữ phụ `#78716c`, nhấn teal đậm `#0f766e`, nền nhấn `#ecfdf5`, viền nhấn `#a7d8c9`. Màu lỗi/cảnh báo/copy thành công giữ vai trò hiện tại, đổi sang sắc ấm tương đương trong các token dưới đây.
- Thang bo góc duy nhất: panel/sidebar/dialog 16px; nút, input, chip OTP, mục sidebar, textarea, hộp cảnh báo 10px; nút icon nhỏ 8px; badge label và pill dạng pill trọn vẹn. Không còn mức 4px/6px/12px lẻ.
- Padding theo nhịp 4px, thoáng hơn hiện tại: hàng bảng 14px dọc × 20px ngang; header danh sách và toolbar 20px ngang; sidebar 16px; mục sidebar 10px × 12px; input min-height 42px.
- Font: Be Vietnam Pro (400;600;800) cho giao diện, IBM Plex Mono (500;700) cho OTP, secret, eyebrow, badge mono và textarea chia sẻ; cả hai nạp từ Google Fonts với `display=swap`, fallback `system-ui`/`ui-monospace`.
- Cột OTP: `table-layout: fixed`, cột 150px trên desktop và 128px dưới 720px; chip OTP đúng 118×38px (mobile 104×38px) ở mọi trạng thái mã/đang-tạo/lỗi/copy xong; cột thao tác 76px, cột Label 132px.
- Không commit trong lúc triển khai (quy ước của project: chỉ commit khi được yêu cầu riêng); mỗi task kết thúc bằng chạy test, không bằng commit.
- Không đổi id/class/hành vi mà test hiện hữu đang dùng (`#app`, `.otp`, `.account-label`, dialog, sidebar…); chỉ được thêm `colgroup` và class cột mới.

## Review Focus

- Font không tải được (offline, mạng chặn Google Fonts): giao diện phải rớt về font hệ thống/mono hệ thống mà không vỡ bố cục hay gây nháy chữ lớn vì `display=swap`; tiếng Việt có dấu khi tải được phải là Be Vietnam Pro thật — Task 1 static test + Task 4 screenshot có dấu (“Ví chính”, “Chưa phân loại”) kiểm chứng.
- Bảng `table-layout: fixed` với email/key dài và nhãn dài: nội dung không được tràn đè lên cột OTP; ở ≤720px bảng giữ bề ngang tối thiểu và cuộn ngang trong `.table-wrap` thay vì bóp cột OTP — Task 3 test cấu trúc + Task 4 screenshot desktop/390px với dữ liệu mẫu dài.
- Chip OTP ở trạng thái “Đang tạo…” và “Lỗi tạo mã”: chữ dài hơn mã 6 số nhưng hộp 118×38px không đổi kích thước, dấu ✓ khi copy xong nằm trong hộp không đẩy cột Label — Task 3 test trạng thái + Task 4 screenshot.
- Tương phản chữ phụ `#78716c` trên nền `#faf9f7`/trắng và teal `#0f766e` trên nền nhấn `#ecfdf5`: giữ đủ đọc được cho chữ nhỏ (eyebrow, nhãn, badge); không hạ xuống các mức xám nhạt hơn trong spec.
- Đổi màu/border ở cả hai lớp CSS (lớp gốc ở đầu file và lớp “Light technical” ghi đè phía sau): không để sót sắc xanh-xám cũ ở selector nào chỉ tồn tại trong một lớp (ví dụ `.share-warning`, `.timer-track` chỉ có ở lớp gốc); static test ở Task 2 quét các hex cũ.

---

### Task 1: Nạp font và đổi họ font

**Files:**
- Modify: `index.html`, `src/styles.css`
- Test: `tests/ui-style.test.ts` (tạo mới)

**Interfaces:**
- Consumes: không.
- Produces:
  - `index.html` có trước `<title>` (hoặc liền sau): `<link rel="preconnect" href="https://fonts.googleapis.com">`, `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>`, và `<link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;600;800&family=IBM+Plex+Mono:wght@500;700&display=swap" rel="stylesheet">`; `theme-color` đổi sang `#faf9f7`.
  - `:root` thứ nhất: `font-family: "Be Vietnam Pro", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;`
  - `--mono: "IBM Plex Mono", ui-monospace, "Cascadia Code", Consolas, monospace;` trong `:root` thứ hai.
  - Mọi stack mono viết tay còn lại trỏ về `var(--mono)`: `.secret` bỏ stack riêng dùng `font-family: var(--mono)` (giữ `font: 13px …` bằng cách đổi thành `font-family` + `font-size`), `.otp` dùng `var(--mono)`, `.otp.is-copied::after` dùng `"Be Vietnam Pro", system-ui, sans-serif`, nút `input[type=file]::file-selector-button` dùng `inherit` thay `system-ui`.

- [ ] **Step 1: Write the failing tests**

Tạo `tests/ui-style.test.ts`:

```ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

describe('font loading', () => {
  it('loads Be Vietnam Pro and IBM Plex Mono from Google Fonts', () => {
    expect(indexHtml).toContain('fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;600;800&family=IBM+Plex+Mono:wght@500;700&display=swap');
    expect(indexHtml).toContain('content="#faf9f7"');
  });

  it('routes UI text to Be Vietnam Pro and mono contexts to IBM Plex Mono', () => {
    expect(styles).toContain('font-family: "Be Vietnam Pro"');
    expect(styles).toContain('--mono: "IBM Plex Mono"');
    expect(styles).not.toContain('font: 600 22px/1.5 ui-monospace');
    expect(styles).not.toContain('font: 13px ui-monospace');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/ui-style.test.ts`
Expected: FAIL — chưa có link font hay stack mới.

- [ ] **Step 3: Implement trong `index.html` và `src/styles.css`**

- Thêm ba thẻ link và đổi `theme-color` đúng Interfaces.
- Đổi `font-family` ở `:root` đầu file, `--mono` ở `:root` thứ hai; thay các stack viết tay trong `.secret`, `.otp`, `.otp.is-copied::after`, `input[type=file]::file-selector-button` như Interfaces. Không đổi cỡ chữ/weight ở bước này.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- tests/ui-style.test.ts`
Expected: PASS.

### Task 2: Bảng màu ấm, thang bo góc và nhịp padding bằng CSS variables

**Files:**
- Modify: `src/styles.css`
- Test: `tests/ui-style.test.ts` (thêm test)

**Interfaces:**
- Consumes: font từ Task 1.
- Produces (tokens thêm vào `:root` đầu file, dùng cho cả hai lớp style):
  - `--bg: #faf9f7; --surface: #ffffff; --ink: #292524; --muted: #78716c; --border: #e7e2d9; --border-strong: #d9d0bf; --accent: #0f766e; --accent-hover: #115e59; --accent-tint: #ecfdf5; --accent-border: #a7d8c9; --danger: #b3261e; --danger-bg: #fef2f2; --warning: #b45309; --copied: #166534;`
  - `--radius-panel: 16px; --radius-control: 10px; --radius-small: 8px;`
  - `--green` hiện hữu đổi giá trị thành `var(--accent)` ở lớp gốc (mọi rule dùng `var(--green)` như `.primary`, `.status`, `.timer-fill`, `.dot` tự đổi theo mà không sửa từng dòng).
- Ánh xạ màu cũ → token mới (không còn hex xanh-xám/teal cũ trong file): nền trang `#f3f7f9` → `var(--bg)`; chữ `#172c3b` → `var(--ink)`; chữ phụ `#64748b`/`#758294`/`#6e7c8e`/`#627084` → `var(--muted)`; viền `#dfe4eb`/`#d3e0e6`/`#d7dee7`/`#cedde4`/`#dce7ec`/`#e9edf2`/`#edf0f4`/`#e6e9ef` → `var(--border)`; viền nhấn/badge cũ (`#bce4e9`, `#c2dee6`, `#c9dde5`, `#91b4c1`) → `var(--accent-border)` hoặc `var(--border-strong)` theo ngữ cảnh badge/chọn mục ở mục dưới; teal mọi sắc (`#087d89`, `#0891a0`, `#12a0b0`, `#096570`) → `var(--accent)`/`var(--accent-hover)`; nền nhấn (`#e9f8fa`, `#edf7fa`, `#e1eff3`, `#f4fafc`, `#f0f3f6`, `#fbfdfe`, `#f0fafb`, `#dcecef` của `.timer-track`) → `var(--accent-tint)` cho trạng thái chọn/hover nhấn, còn lại `var(--surface)`; đỏ lỗi (`#a52d38`, `#b83a42`, `#edc4c9`, `#fff0f1`) → `var(--danger)`/`var(--danger-bg)`; vàng cảnh báo giữ nguyên vai trò qua `--warning`; nền copy xong `#d8f3e7`/`#6dc8a0`/`#176d51` → tint accent + `var(--copied)` cho dấu ✓.
- Bo góc áp dụng: `.panel`, `.project-sidebar`, dialog (`.account-dialog, .share-dialog, .project-dialog`) → `var(--radius-panel)`; `input`, `.primary`, `.cancel`, `.secondary`, `.share-warning`, `.share-preview`, `textarea`, `.otp`, `.project-nav-item` → `var(--radius-control)`; `.icon-button`, `.text-button`, `input[type=file]::file-selector-button` → `var(--radius-small)`; `.account-label` → `999px`; `.badge` giữ pill.
- Padding áp dụng: `td` 14px × 20px (mobile 12px); `th` 12px × 20px; `.list-header` 20px; `.toolbar` 16px 20px 12px; `.project-sidebar` 16px; `.project-nav-item` 10px × 12px; `input` giữ padding ngang 10px nhưng `min-height: 42px` ở lớp ghi đè.

- [ ] **Step 1: Write the failing tests**

Thêm vào `tests/ui-style.test.ts`:

```ts
describe('warm tokens', () => {
  it('defines the warm palette and radius scale as variables', () => {
    for (const token of ['--bg: #faf9f7', '--ink: #292524', '--muted: #78716c', '--border: #e7e2d9', '--accent: #0f766e', '--radius-panel: 16px', '--radius-control: 10px', '--radius-small: 8px']) {
      expect(styles).toContain(token);
    }
  });

  it('leaves no legacy blue-grey or teal hexes behind', () => {
    for (const legacy of ['#087d89', '#0891a0', '#12a0b0', '#d3e0e6', '#172c3b', '#f3f7f9', '#627c8b']) {
      expect(styles).not.toContain(legacy);
    }
  });

  it('uses the unified radius scale on panels, controls and badges', () => {
    expect(styles).toContain('border-radius: var(--radius-panel)');
    expect(styles).toContain('border-radius: var(--radius-control)');
    expect(styles).toContain('border-radius: var(--radius-small)');
    expect(styles).toMatch(/\.account-label \{[^}]*border-radius: 999px/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/ui-style.test.ts`
Expected: FAIL — tokens chưa có, hex cũ còn nguyên.

- [ ] **Step 3: Implement trong `src/styles.css`**

- Thêm các token ở Interfaces vào `:root` đầu file; đổi `--green` thành `var(--accent)` (giữ tên biến để không sửa các rule dùng nó) — hoặc đổi mọi chỗ dùng `var(--green)` sang `var(--accent)` rồi xoá biến cũ, một trong hai cách, miễn file nhất quán.
- Quét toàn bộ hai lớp style và thay hex/bán kính/padding theo đúng ánh xạ ở Interfaces, gồm cả các selector chỉ có ở lớp gốc (`.share-warning`, `.timer-track`, `.cancel`, `.text-button`) và chỉ có ở lớp sau (`.project-sidebar`, `.project-nav-item`, dialog). Không đổi selector, cấu trúc rule hay media query ngoài các giá trị được liệt kê.
- Giữ nguyên hiệu ứng chuyển động, `prefers-reduced-motion`, trạng thái hover/focus/is-editing/is-copied/is-urgent và các rule layout sidebar/dialog đã có.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- tests/ui-style.test.ts && npm run test -- tests/app.test.ts`
Expected: PASS cả hai file (app test đảm bảo không đổi hành vi/DOM).

### Task 3: Cột OTP cố định vị trí

**Files:**
- Modify: `src/app.ts`, `src/styles.css`
- Test: `tests/ui-style.test.ts`, `tests/app.test.ts`

**Interfaces:**
- Consumes: tokens từ Task 2 (`--accent`, `--radius-control` cho chip).
- Produces:
  - Template bảng trong `src/app.ts` thêm ngay sau `<table>`: `<colgroup><col class="col-email"><col class="col-key"><col class="col-otp"><col class="col-actions"><col class="col-label"></colgroup>`; `th` cột OTP có `class="otp-heading"`; ô OTP tạo trong `renderAccounts` có `className = 'otp-cell'`.
  - CSS: `table { table-layout: fixed; }`, `.col-otp { width: 150px; }`, `.col-actions { width: 76px; }`, `.col-label { width: 132px; }`; `.otp-cell { text-align: center; }`, `.otp-heading { text-align: center; }`; `.otp { width: 118px; height: 38px; display: inline-flex; align-items: center; justify-content: center; padding: 0; box-sizing: border-box; }` thay cho `min-width` hiện tại (giữ `position: relative` cho dấu ✓).
  - Trong media ≤720px: `.col-otp { width: 128px; }`, `.otp { width: 104px; }`, và `table { min-width: 640px; }` để `.table-wrap` cuộn ngang thay vì bóp cột.
  - `.otp:disabled` (trạng thái đang tạo/lỗi) giữ nguyên hộp: chỉ đổi `font-size: 12px` (lỗi) — không đổi width/height/padding.

- [ ] **Step 1: Write the failing tests**

Thêm vào `tests/ui-style.test.ts`:

```ts
describe('fixed OTP column', () => {
  it('fixes the OTP column and chip geometry in CSS', () => {
    expect(styles).toContain('table-layout: fixed');
    expect(styles).toMatch(/\.col-otp \{ width: 150px; \}/);
    expect(styles).toMatch(/\.otp \{[^}]*width: 118px; height: 38px/);
  });
});
```

Thêm vào `describe('project sidebar', …)` trong `tests/app.test.ts` một test cấu trúc:

```ts
it('renders a fixed OTP column with one chip per visible account', async () => {
  mount([projected('a', 'Project A'), projected('b', 'Project B')]);
  expect(root.querySelector('table colgroup .col-otp')).not.toBeNull();
  expect(root.querySelectorAll('td.otp-cell')).toHaveLength(2);
  expect(root.querySelector('th.otp-heading')?.textContent).toBe('MÃ OTP');
  await settle();
  const chip = root.querySelector<HTMLButtonElement>('.otp')!;
  expect(chip.textContent?.trim()).toMatch(/^\d{3} \d{3}$/);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm run test -- tests/ui-style.test.ts tests/app.test.ts`
Expected: FAIL — chưa có `colgroup`/kích thước chip cố định.

- [ ] **Step 3: Implement trong `src/app.ts` và `src/styles.css`**

- Template: chèn `colgroup` đúng Interfaces ngay trong `<table>` trước `<thead>`; thêm `class="otp-heading"` vào `th` Mã OTP.
- `renderAccounts`: đặt `otpCell.className = 'otp-cell'` khi tạo ô OTP (không đổi nội dung/handler).
- CSS theo đúng Interfaces: thêm `table-layout: fixed` vào rule `table` hiện có; thêm các rule `.col-*`, `.otp-cell`, `.otp-heading`; sửa rule `.otp` ở lớp gốc sang hộp cố định (bỏ `min-width: 126px` và padding cũ, giữ màu/font/letter-spacing hiện tại sau Task 1–2); bổ sung các khai báo trong media ≤720px hiện có. Kiểm tra `.otp.is-copied::after` vẫn neo theo chip (`position: relative` trên `.otp` ở lớp sau được giữ).

- [ ] **Step 4: Run tests to verify it passes**

Run: `npm run test -- tests/ui-style.test.ts tests/app.test.ts`
Expected: PASS cả hai file.

### Task 4: README và kiểm chứng bằng ảnh chụp

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: kết quả Task 1–3.
- Produces: README mô tả đúng giao diện mới; bằng chứng ảnh chụp desktop/390px đối chiếu mockup G.

- [ ] **Step 1: Cập nhật README**

- Đoạn UI ở mục “Sử dụng” (đoạn bắt đầu “UI Light technical”): đổi mô tả sang tông ấm minimalist — Be Vietnam Pro cho giao diện, IBM Plex Mono cho OTP/secret, thang bo góc 16/10/8/pill, cột OTP cố định vị trí không xê dịch theo nội dung.
- Dòng trạng thái kiểm chứng ở mục “Các lệnh kiểm tra”: sửa theo kết quả thật của Step 3 (số file/số test).

- [ ] **Step 2: Chạy kiểm chứng và chụp ảnh**

Run: `npm run typecheck && npm run test && npm run build`
Expected: cả ba pass.

Chụp ảnh bằng Chrome headless qua CDP như các đợt trước (profile tạm riêng, seed dữ liệu mẫu gồm email dài và label dài để thấy cột OTP không xê dịch):
- Desktop 1440px trang chính “Tất cả” và một project đã lọc.
- Mobile 390px trang chính.
Đọc lại các file PNG và đối chiếu: nền ấm, bo góc thống nhất, dấu tiếng Việt bằng Be Vietnam Pro, chip OTP thẳng hàng ở cả trạng thái có mã/đang tạo ở hàng khác nhau; mobile bảng cuộn ngang được, sidebar thành chip.

- [ ] **Step 3: Bàn giao**

Báo cáo kèm ảnh chụp: các file đã đổi, kết quả ba lệnh kiểm chứng, và xác nhận trực quan cột OTP đứng yên. Không tự deploy, không commit.
