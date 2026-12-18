# Project Groups Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gom các account 2FA theo một trường `project` riêng (giữ nguyên `label`) trong các nhóm collapse — nhóm đầu mở sẵn, các nhóm dưới đóng.

**Architecture:** Thêm `project?: string` vào model account theo đúng khuôn của `label` (validate/trim/giới hạn 48 ký tự, storage version 1 không đổi, import/export mang theo). Một helper thuần `groupAccounts` trong `src/groups.ts` chịu trách nhiệm khóa nhóm, tên hiển thị và thứ tự nhóm; `src/app.ts` render header nhóm collapse trong bảng hiện tại và thêm ô Project có `datalist` gợi ý vào form. Trạng thái đóng/mở giữ trong bộ nhớ của phiên trang.

**Tech Stack:** TypeScript, Vite, Vitest + jsdom. Không thêm dependency nào.

**Spec:** `docs/superpowers/specs/2026-12-18-project-groups-design.md`

## Global Constraints

- Project tối đa 48 ký tự sau khi trim; rỗng thì bỏ hẳn trường, như label.
- Storage và export vẫn `version: 1`; `project` là trường tùy chọn, chỉ ghi khi có giá trị. Payload cũ thiếu `project` phải đọc bình thường.
- Nhóm gom theo khóa project đã trim, không phân biệt hoa thường; “Chưa phân loại” luôn ở cuối; nhóm có tên xếp theo thứ tự xuất hiện đầu tiên.
- Mặc định mở trang: nhóm hiển thị đầu tiên mở, các nhóm còn lại đóng. Trạng thái đóng/mở chỉ giữ trong phiên, không ghi storage.
- Không commit trong lúc triển khai (quy ước của project: chỉ commit khi được yêu cầu riêng); mỗi task kết thúc bằng chạy test, không bằng commit.
- Mọi giá trị account/project render bằng `textContent`, không chèn HTML (giữ nguyên quy tắc của template hiện tại trong `src/app.ts`).

## Review Focus

- Project chứa ký tự markup hoặc hoa/thường/khoảng trắng biến thể (`<img …>`, `UAT` vs ` uat `): phải hiện dạng text và gom cùng một nhóm — Task 3 và Task 4 có test.
- Account không project đứng đầu danh sách lẫn giữa account có project: nhóm “Chưa phân loại” vẫn cuối và nhóm mở sẵn là nhóm hiển thị đầu tiên có tên, không phải nhóm chưa phân loại — Task 3 có test.
- Sửa account đổi project trong lúc form đang mở ở tab khác, hoặc project bị đổi giữa lúc xác nhận xóa: phải phát hiện thay đổi như label hiện tại, không xóa nhầm — Task 4 có test.
- Hàng account trong nhóm đóng: không hiển thị, không nhận focus/click OTP được, và khôi phục focus sau sửa/xóa không rơi vào hàng đang ẩn — Task 4 có test về `hidden` và focus fallback.
- Project quá dài hoặc sai kiểu trong file/link nhập: quá dài bị cắt còn 48 như label, sai kiểu tính là dòng lỗi, không được làm hỏng roundtrip unicode của link chia sẻ — Task 2 có test.

---

### Task 1: Trường `project` trong model account và storage

**Files:**
- Modify: `src/accounts.ts`
- Test: `tests/accounts.test.ts`

**Interfaces:**
- Consumes: không.
- Produces: `Account.project?: string`, `AccountInput.project?: string`; `AccountValidationError.field` thêm `'project'`; message lỗi `Project tối đa 48 ký tự.`; `validateAccount` trim project, bỏ khi rỗng; `saveAccounts`/`loadAccounts` roundtrip `project` khi có và payload `project` không phải string bị coi là hỏng (khóa ghi như label).

- [ ] **Step 1: Write the failing test**

Thêm vào `tests/accounts.test.ts` một `describe('optional account projects', …)` theo khuôn của `optional account labels` ở dòng 82:

```ts
it('trims projects, removes blank projects and keeps legacy accounts compatible', () => {
  expect(validateAccount({ ...first, project: '  Project A  ' }, [])).toEqual({
    email: first.email, secret: first.secret, project: 'Project A',
  });
  expect(updateAccount([{ ...first, project: 'Project A' }], first.id, { ...first, project: '   ' }))
    .toEqual([first]);
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, accounts: [first] }));
  expect(loadAccounts(localStorage)).toEqual({ ok: true, accounts: [first] });
});

it('roundtrips projects and validates length without changing duplicate rules', () => {
  const projected = { ...first, project: 'x'.repeat(48) };
  saveAccounts(localStorage, [projected]);
  expect(loadAccounts(localStorage)).toEqual({ ok: true, accounts: [projected] });
  expect(() => validateAccount({ ...first, project: 'x'.repeat(49) }, []))
    .toThrow('Project tối đa 48 ký tự');
  expect(() => addAccount([first], { ...first, project: 'Project B' }, 'new'))
    .toThrow('đã tồn tại');
});

it.each([42, null, {}, 'x'.repeat(49)])('preserves corrupt project payloads: %s', (project) => {
  const raw = JSON.stringify({ version: 1, accounts: [{ ...first, project }] });
  localStorage.setItem(STORAGE_KEY, raw);
  expect(loadAccounts(localStorage).ok).toBe(false);
  expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/accounts.test.ts`
Expected: FAIL — `project` chưa có trong type/validate nên các expectation trên lệch (typecheck trong test có thể báo lỗi biên dịch, vẫn tính là fail đúng lý do).

- [ ] **Step 3: Implement `project` in `src/accounts.ts`**

- Thêm `project?: string` vào `Account` và `AccountInput`; thêm `'project'` vào union của `AccountValidationError.field`.
- Trong `validateAccount`, xử lý project song song với label: `const project = input.project?.trim(); if (project && project.length > 48) throw new AccountValidationError('Project tối đa 48 ký tự.', 'project');` và trả về kèm `...(project ? { project } : {})`.
- Trong `loadAccounts`: điều kiện record thêm `(value.project !== undefined && typeof value.project !== 'string')` thì hỏng; truyền `project: value.project as string | undefined` vào `validateAccount` như label.
- Trong `saveAccounts`: map thêm `...(project ? { project } : {})` cạnh label.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- tests/accounts.test.ts`
Expected: PASS toàn bộ file, kể cả các test label/duplicate cũ.

### Task 2: Project trong export/import/link chia sẻ

**Files:**
- Modify: `src/share.ts`
- Test: `tests/share.test.ts`, `tests/share-url.test.ts`

**Interfaces:**
- Consumes: `Account.project?: string` từ Task 1.
- Produces: `createExportPayload` ghi `project` khi có; `parseImportPayload` chấp nhận `project` string (trim + cắt 48 ký tự, rỗng thành `undefined`), dòng có `project` không phải string tính là `malformed`; `mergeAccounts` giữ project qua `validateAccount` của Task 1.

- [ ] **Step 1: Write the failing tests**

Trong `tests/share.test.ts`: thêm `project: 'Project A'` vào `second` (dòng 9) và sửa expectation của test `omits browser ids and keeps email, secret and label` (dòng 17) cộng thêm một test mới:

```ts
it('keeps projects on export, parse and merge, truncating long ones like labels', () => {
  const payload = createExportPayload([second]);
  expect(payload.accounts[0]).toEqual({ email: second.email, secret: second.secret, label: 'UAT', project: 'Project A' });
  const parsed = parseImportText(JSON.stringify({
    version: 1,
    accounts: [
      { email: 'p@example.com', secret: 'MY', project: '  Project B  ' },
      { email: 'q@example.com', secret: 'MY', project: 'x'.repeat(60) },
      { email: 'r@example.com', secret: 'MY', project: 42 },
    ],
  }));
  expect(parsed).toEqual({
    ok: true,
    value: {
      entries: [
        { email: 'p@example.com', secret: 'MY', project: 'Project B' },
        { email: 'q@example.com', secret: 'MY', project: 'x'.repeat(48) },
      ],
      malformed: 1,
    },
  });
  if (!parsed.ok) return;
  const merged = mergeAccounts([], parsed.value.entries, ids());
  expect(merged).toMatchObject({ ok: true, value: { added: 2 } });
  if (merged.ok) expect(merged.value.accounts.map((a) => a.project)).toEqual(['Project B', 'x'.repeat(48)]);
});
```

(Trường `label` không có trong payload mẫu thì entry vẫn có khóa `label: undefined` như hiện tại; `toEqual` bỏ qua khóa undefined nên không đổi các test cũ — nếu test cũ dùng `toEqual` với entry có `project: undefined` thì cũng bỏ qua tương tự.)

Trong `tests/share-url.test.ts`: thêm `project: 'Project A'` vào hằng `first` (dòng 8) và thêm `project: first.project` vào entry đầu trong expectation của test `round-trips through gzip and keeps unicode labels` (dòng 47) — cùng một sửa đổi, không thêm test mới.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm run test -- tests/share.test.ts tests/share-url.test.ts`
Expected: FAIL ở các expectation mới (payload/entries thiếu `project`).

- [ ] **Step 3: Implement `project` in `src/share.ts`**

- `createExportPayload`: map thêm `...(project ? { project } : {})` và destructure thêm `project`.
- Đổi helper `trimLabel` thành helper dùng chung cho cả hai trường tùy chọn (cắt 48 ký tự, không phải string thì `undefined`), ví dụ `trimOptionalText`.
- `parseImportPayload`: điều kiện malformed thêm `(item.project !== undefined && typeof item.project !== 'string')`; entry push thêm `project: trimOptionalText(item.project)`.
- `mergeAccounts`: truyền `project: entry.project` vào `validateAccount` (đã trim/cắt 48 ở bước parse hoặc qua `trimOptionalText` khi gọi trực tiếp), giữ nguyên đếm `invalid`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm run test -- tests/share.test.ts tests/share-url.test.ts`
Expected: PASS toàn bộ.

### Task 3: Helper gom nhóm thuần `src/groups.ts`

**Files:**
- Create: `src/groups.ts`
- Test: `tests/groups.test.ts`

**Interfaces:**
- Consumes: `Account` từ Task 1.
- Produces:
  - `projectGroupKey(project: string | undefined): string` — trim rồi `toLowerCase()`, rỗng/`undefined` thành `''`.
  - `type AccountGroup = { key: string; name: string | null; accounts: Account[] }` — `name` là cách viết project của account đầu tiên trong nhóm, `null` với nhóm chưa phân loại.
  - `groupAccounts(accounts: readonly Account[]): AccountGroup[]` — nhóm có tên theo thứ tự xuất hiện đầu tiên, nhóm `''` luôn cuối nếu có, trong nhóm giữ nguyên thứ tự account.

- [ ] **Step 1: Write the failing test**

Tạo `tests/groups.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { groupAccounts, projectGroupKey } from '../src/groups';
import type { Account } from '../src/accounts';

const a = (id: string, project?: string): Account =>
  ({ id, email: `${id}@example.com`, secret: 'MY', ...(project ? { project } : {}) });

describe('projectGroupKey', () => {
  it('trims and lowercases, mapping missing projects to the empty key', () => {
    expect(projectGroupKey('  Project A ')).toBe('project a');
    expect(projectGroupKey('UAT')).toBe('uat');
    expect(projectGroupKey(undefined)).toBe('');
    expect(projectGroupKey('   ')).toBe('');
  });
});

describe('groupAccounts', () => {
  it('groups by case-insensitive project in first-appearance order, uncategorized last', () => {
    const accounts = [a('1'), a('2', 'Project B'), a('3', 'Project A'), a('4', 'project b'), a('5')];
    const groups = groupAccounts(accounts);
    expect(groups.map((g) => [g.key, g.name, g.accounts.map((x) => x.id)])).toEqual([
      ['project b', 'Project B', ['2', '4']],
      ['project a', 'Project A', ['3']],
      ['', null, ['1', '5']],
    ]);
  });

  it('returns no groups for an empty list and one uncategorized group when nothing is projected', () => {
    expect(groupAccounts([])).toEqual([]);
    expect(groupAccounts([a('1'), a('2')])).toEqual([
      { key: '', name: null, accounts: [a('1'), a('2')] },
    ]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/groups.test.ts`
Expected: FAIL — module `../src/groups` chưa tồn tại.

- [ ] **Step 3: Implement `src/groups.ts`**

Viết hai export đúng interface trên: duyệt account một lượt, `Map` theo `projectGroupKey` cho nhóm có tên (chỉ tạo khi gặp lần đầu để giữ thứ tự và giữ casing đầu tiên làm `name`), gom account không project vào nhóm riêng luôn đưa xuống cuối. Không mutate mảng đầu vào.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- tests/groups.test.ts`
Expected: PASS.

### Task 4: Form Project + danh sách nhóm collapse trong `app.ts` và `styles.css`

**Files:**
- Modify: `src/app.ts`, `src/styles.css`
- Test: `tests/app.test.ts`

**Interfaces:**
- Consumes: `groupAccounts`, `projectGroupKey`, `AccountGroup` từ Task 3; `Account.project` từ Task 1.
- Produces (hành vi UI mà test của task này chốt):
  - Ô `#project` (`list="project-suggestions"`) giữa Secret và Label trong dialog account, có `<datalist id="project-suggestions">`; option là tên các nhóm có tên hiện tại.
  - Mỗi nhóm render một `tr.project-group-row` (không có `data-account-id`) chứa `td[colspan=5] > button.group-toggle[data-group-key]` với text `<tên> · <N> tài khoản` (nhóm rỗng hiển thị `Chưa phân loại`), thuộc tính `aria-expanded`.
  - Hàng account có thêm `dataset.groupKey`; nhóm đóng đặt `row.hidden = true` cho các hàng của nhóm.
  - Nhóm đầu tiên trong thứ tự hiển thị mở sẵn; `groupOpenState: Map<string, boolean>` trong `mountApp` ghi đè lựa chọn của người dùng trong phiên, key không còn nhóm nào thì bị dọn khi render.

- [ ] **Step 1: Write the failing tests**

Thêm vào `tests/app.test.ts` một `describe('project groups', …)` dùng các helper sẵn có (`mount`, `input`, `button`, `submit`, `external`, `account`):

```ts
const projected = (id: string, project?: string, extra: Partial<Account> = {}): Account =>
  ({ id, email: `${id}@example.com`, secret: 'MY', ...(project ? { project } : {}), ...extra });

function groupToggles() {
  return [...root.querySelectorAll<HTMLButtonElement>('.group-toggle')];
}
function accountRow(id: string) {
  return root.querySelector<HTMLTableRowElement>(`tr[data-account-id="${id}"]`)!;
}

it('renders collapsible groups with the first group open and later groups collapsed', () => {
  mount([projected('a', 'Project A'), projected('b', 'project a'), projected('c', 'Project B'), projected('d')]);
  const toggles = groupToggles();
  expect(toggles.map((t) => t.textContent)).toEqual([
    'Project A · 2 tài khoản', 'Project B · 1 tài khoản', 'Chưa phân loại · 1 tài khoản',
  ]);
  expect(toggles.map((t) => t.getAttribute('aria-expanded'))).toEqual(['true', 'false', 'false']);
  expect(accountRow('a').hidden).toBe(false);
  expect(accountRow('c').hidden).toBe(true);
  expect(accountRow('d').hidden).toBe(true);
});
```

```ts
it('toggles a group in place and keeps the choice across re-renders in the session', async () => {
  mount([projected('a', 'Project A'), projected('c', 'Project B')]);
  groupToggles()[1].click();
  expect(groupToggles()[1].getAttribute('aria-expanded')).toBe('true');
  expect(accountRow('c').hidden).toBe(false);
  external([projected('a', 'Project A', { label: 'External' }), projected('c', 'Project B')]);
  expect(accountRow('c').hidden).toBe(false);
  dispose!(); dispose = mountApp(root);
  expect(accountRow('c').hidden).toBe(true);
});

it('adds and edits through the project field, moving accounts into the opened target group', async () => {
  mount([projected('a', 'Project A')]);
  button('+ Thêm tài khoản').click();
  expect([...root.querySelectorAll('#project-suggestions option')].map((o) => o.value)).toEqual(['Project A']);
  input('email').value = 'new@example.com'; input('secret').value = 'MY'; input('project').value = 'Project B';
  root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  const added = [...root.querySelectorAll<HTMLTableRowElement>('tr[data-account-id]')]
    .find((r) => r.textContent.includes('new@example.com'))!;
  expect(added.dataset.groupKey).toBe('project b');
  expect(added.hidden).toBe(false);
  added.querySelector<HTMLButtonElement>('[aria-label^="Sửa"]')!.click();
  expect(input('project').value).toBe('Project B');
  input('project').value = 'Project A';
  root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  expect(added.dataset.groupKey).toBe('project a');
  expect(loadAccounts(localStorage).ok).toBe(true);
});

it('focuses an invalid project and keeps the draft', async () => {
  mount([]);
  button('+ Thêm tài khoản').click();
  input('email').value = 'x@example.com'; input('secret').value = 'MY';
  input('project').value = 'x'.repeat(49);
  root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  expect(root.querySelector('#form-error')!.textContent).toContain('Project');
  expect(document.activeElement).toBe(input('project'));
  expect(input('project').getAttribute('aria-invalid')).toBe('true');
  expect(input('project').value).toBe('x'.repeat(49));
});

it('renders a markup-like project name as text', () => {
  mount([projected('a', '<img src=x onerror=alert(1)>')]);
  expect(groupToggles()[0].textContent).toContain('<img src=x onerror=alert(1)>');
  expect(root.querySelector('tbody img')).toBeNull();
});

it('does not restore focus into a collapsed row after a re-render', () => {
  mount([projected('a', 'Project A'), projected('c', 'Project B')]);
  accountRow('c').querySelector<HTMLButtonElement>('[aria-label^="Sửa"]')!.focus();
  external([projected('a', 'Project A'), projected('c', 'Project B', { label: 'External' })]);
  expect(document.activeElement).toBe(root.querySelector('#add-account'));
});

it('does not delete an account whose project changed during confirmation', () => {
  mount([projected('a', 'Project A')]);
  vi.mocked(window.confirm).mockImplementationOnce(() => {
    saveAccounts(localStorage, [projected('a', 'Project B')]);
    return true;
  });
  root.querySelector<HTMLButtonElement>('[data-account-id="a"] [aria-label^="Xóa"]')!.click();
  expect(loadAccounts(localStorage)).toEqual({ ok: true, accounts: [projected('a', 'Project B')] });
  expect(root.querySelector('#form-error')!.textContent).toContain('đã thay đổi');
});
```

Lưu ý khi viết test thật: `button('Sửa')` trong helper tìm theo text/`aria-label` bắt đầu bằng `Sửa tài khoản` — vẫn khớp nút bút của hàng account; nút toggle không được đặt text hay `aria-label` bắt đầu bằng `Sửa`/`Xóa`. Các test cũ truy vấn `tbody` có thêm hàng header nhóm: chúng dùng `tr[data-account-id]` hoặc `.account-label` nên không đổi; nếu có test nào đếm mọi `tr` trong `tbody` thì sửa expectation của test đó trong task này và nêu rõ trong bàn giao.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/app.test.ts`
Expected: FAIL — chưa có `.group-toggle`, `#project`, `data-group-key`.

- [ ] **Step 3: Implement trong `src/app.ts`**

Form và dữ liệu:
- Thêm field Project vào template dialog giữa Secret và Label, kèm `<datalist id="project-suggestions">`; lấy `projectInput` bằng `find('#project')` như các input khác.
- Thêm `projectInput` vào mọi chỗ xoá `aria-invalid` (`showError`, `resetForm`), điền sẵn trong `beginEdit` (`account.project ?? ''`), và đưa vào object input trong `onSubmit`. Map lỗi field `project` tới `projectInput` trong catch của `onSubmit`.
- Viết `populateProjectSuggestions(source: readonly Account[])`: thay toàn bộ option của datalist bằng tên các nhóm có tên từ `groupAccounts(source)` (bỏ nhóm `name === null`), tạo option bằng `document.createElement('option')` và gán `value` — không innerHTML với dữ liệu account. Gọi trong `beginAdd` (với `fresh`) và `beginEdit` trước khi mở dialog.

Render nhóm:
- Khai báo `const groupOpenState = new Map<string, boolean>();` cạnh `otpButtons`.
- Trong `renderAccounts`: tính `const groups = groupAccounts(accounts);` trước khi lặp; xoá khỏi `groupOpenState` các key không còn trong `groups`; với mỗi nhóm, hiệu lực mở là `groupOpenState.get(group.key) ?? (index === 0)`.
- Trước các hàng account của nhóm, tạo `tr.project-group-row > td[colspan=5] > button.group-toggle` với `dataset.groupKey = group.key`, `aria-expanded` theo hiệu lực mở, và textContent `${group.name ?? 'Chưa phân loại'} · ${group.accounts.length} tài khoản` (có thể kèm span mũi tên `aria-hidden`, phần text vẫn lấy bằng `textContent` của nút như test kỳ vọng — nếu tách span thì text nút vẫn ghép lại đúng chuỗi trên).
- Hàng account: thêm `row.dataset.groupKey = group.key` và `row.hidden = !open`; giữ nguyên mọi cell/handler hiện tại (OTP, sửa, xoá, badge label). Vẫn gọi `fillOtp` cho hàng ẩn qua `refreshClock` như hiện tại — không đổi luồng OTP.
- Toggle: click handler trên nút ghi `groupOpenState.set(key, !effectiveOpen)`, cập nhật ngay `aria-expanded` của nút và `hidden` của mọi `tr[data-group-key]` cùng nhóm trong `tbody` (duyệt bằng `dataset`, không render lại toàn bảng để giữ focus và trạng thái OTP).

Thêm/sửa:
- Trong `onSubmit`, sau khi tạo `next` thành công qua `addAccount`/`updateAccount` và trước `commit`, xác định account vừa lưu (theo `editingId` hoặc phần tử cuối) và `groupOpenState.set(projectGroupKey(saved.project), true)` để nhóm đích tự mở khi render sau commit.
- Trong `deleteAccount`, điều kiện phát hiện đổi ở tab khác thêm `|| current.project !== account.project`.
- Khôi phục focus cuối `renderAccounts`: finder hiện tại tìm `[data-action]` theo `data-account-id`; thêm điều kiện hàng chứa không `hidden` để không focus vào hàng đang đóng, fallback về `addButton` như hiện tại.

CSS (`src/styles.css`, thêm cuối phần liên quan tới bảng):
- `.project-group-row td` nền khác các hàng account một chút (bám `--green`/màu bảng hiện có), padding gọn; `.group-toggle` trong suốt, chữ đậm, full-width, canh trái; mũi tên đổi hướng theo `[aria-expanded="true"]` nếu dùng span mũi tên.
- Tuân thủ sẵn hệ thống hiện có: hàng `hidden` đã bị `[hidden] { display: none !important; }` che; media `prefers-reduced-motion` đã tắt transition toàn cục nên không thêm animation mở/đóng nào.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- tests/app.test.ts`
Expected: PASS toàn bộ file (kể cả các test label/share cũ có thêm hàng header). Nếu phải sửa expectation của test cũ vì hàng header, đó là phần của task này.

### Task 5: Tài liệu README và kiểm chứng toàn bộ

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: hành vi của Task 1–4.
- Produces: README mô tả đúng project/groups; kết quả `typecheck`/`test`/`build` để bàn giao.

- [ ] **Step 1: Cập nhật README**

- Mục “Sử dụng”: thêm project vào bước 1 (ô Project tùy chọn, gợi ý project đã có) và một câu ở đoạn label: account gom theo project thành nhóm collapse kèm số lượng, nhóm đầu mở sẵn, nhóm không có project là “Chưa phân loại”.
- Mục “Dữ liệu local”: schema thêm `project` tùy chọn cạnh `label`.
- Mục “Nhập, xuất và chia sẻ”: schema JSON thêm `project` tùy chọn; quy tắc nhập thêm “Project dài bị cắt còn 48 ký tự như label”.
- Mục “Cấu trúc”: thêm dòng `src/groups.ts` và sửa số file/test ở mục “Các lệnh kiểm tra” theo kết quả thật của Step 2.
- Checklist kiểm tra thủ công: thêm mục gom nhóm (mở trang thấy nhóm đầu mở, nhóm dưới đóng; bấm header đóng/mở; `aria-expanded`; viewport ~390px bảng vẫn cuộn ngang được).

- [ ] **Step 2: Chạy kiểm chứng và cập nhật số liệu**

Run: `npm run typecheck && npm run test && npm run build`
Expected: cả ba pass. Cập nhật dòng trạng thái kiểm chứng trong README bằng số file test và số test thật (kể cả `tests/groups.test.ts` mới). Không tự deploy, không commit.

- [ ] **Step 3: Bàn giao**

Báo cáo: các file đã đổi, kết quả ba lệnh kiểm chứng, và lưu ý rằng kiểm tra trên trình duyệt thật (gồm `datalist` gợi ý và collapse bằng bàn phím) chưa được thực hiện trong plan này, để người dùng tự chạy `npm run preview` như các mục chưa kiểm chứng trước đây của README.
