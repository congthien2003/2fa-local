# Project Sidebar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thay nhóm collapse trong bảng bằng sidebar chọn project và list phẳng theo project đang chọn, với danh sách project lưu riêng (kể cả project rỗng) và dialog quản lý project (thêm/đổi tên/xoá).

**Architecture:** Module mới `src/projects.ts` ôm key lưu riêng `2fa-local.projects.v1` (mảng tên, đọc chịu lỗi). `src/groups.ts` mở rộng thành nơi suy ra các nhóm sidebar từ hợp của danh sách đã lưu và tên trên tài khoản, cộng các thao tác hàng loạt đổi tên/gỡ project. `src/share.ts` mang thêm `projects` cấp trên cùng trong export/link. `src/app.ts` dựng sidebar + lọc list phẳng, dialog quản lý project và đồng bộ cả hai key lưu trữ; bỏ toàn bộ cơ chế collapse vừa làm.

**Tech Stack:** TypeScript, Vite, Vitest + jsdom. Không thêm dependency nào.

**Spec:** `docs/superpowers/specs/2026-12-18-project-sidebar-design.md`

## Global Constraints

- Key danh sách project: `2fa-local.projects.v1`, JSON mảng chuỗi; tên trim, 1–48 ký tự, không trùng khi so không phân biệt hoa thường, giữ cách viết đầu tiên.
- Tài khoản giữ nguyên trường `project` dạng tên; schema tài khoản và dòng tài khoản trong export không đổi. Export/link thêm `projects?: string[]` cấp trên cùng chỉ khi không rỗng; payload cũ thiếu `projects` vẫn nhập bình thường và ngược lại app cũ bỏ qua khóa lạ.
- Lựa chọn sidebar chỉ giữ trong bộ nhớ phiên, mặc định “Tất cả tài khoản” (`null`); không lưu lựa chọn.
- Đọc danh sách project chịu lỗi: hỏng thì coi như rỗng, không khóa ghi tài khoản; sidebar luôn là hợp của danh sách đã lưu và tên suy ra từ tài khoản.
- Thứ tự sidebar: tên đã lưu theo thứ tự danh sách, tên chỉ có trên tài khoản nối tiếp theo xuất hiện đầu tiên, “Chưa phân loại” cuối và chỉ khi còn tài khoản chưa gắn project.
- Ghi đổi tên/xoá project: ghi tài khoản trước, danh sách project sau. Xoá project không bao giờ xoá tài khoản.
- Không commit trong lúc triển khai (quy ước của project: chỉ commit khi được yêu cầu riêng); mỗi task kết thúc bằng chạy test, không bằng commit.
- Mọi tên project/tài khoản render bằng `textContent`/`value`, không chèn HTML.

## Review Focus

- Danh sách project hỏng/thiếu/không phải mảng/trùng khác hoa thường/dài quá 48: phải đọc chịu lỗi, khử trùng và sidebar vẫn hiện đúng tên suy ra từ tài khoản — Task 1 và Task 4 có test.
- Project rỗng trong danh sách riêng: chọn vào được ở sidebar, hiện đúng dòng trống của project, thêm tài khoản vào nó qua gợi ý form đưa số lượng lên 1, đổi tên/xoá project rỗng không đụng tài khoản nào — Task 4 và Task 5 có test.
- Đổi tên/xoá trong dialog dựa trên dữ liệu cũ trong khi tab khác đã đổi tài khoản hoặc danh sách: đọc lại mới trước khi ghi, báo “không còn tồn tại” và không ghi đè thay đổi của tab kia — Task 5 có test.
- Payload nhập có `projects` sai kiểu (không phải mảng, phần tử không phải chuỗi, trùng, quá dài) và trường hợp mọi tài khoản trùng nhưng vẫn phải hợp danh sách project: tên hỏng bị bỏ qua, project rỗng trong file vẫn được mang sang — Task 3 và Task 4 có test.
- Project đang chọn biến mất khỏi sidebar (hết tài khoản suy ra và không có trong danh sách đã lưu) thì lựa chọn rơi về “Tất cả”, còn project rỗng đã lưu thì vẫn chọn được — Task 4 có test phân biệt hai trường hợp này.

---

### Task 1: Module danh sách project `src/projects.ts`

**Files:**
- Create: `src/projects.ts`
- Test: `tests/projects.test.ts`

**Interfaces:**
- Consumes: không.
- Produces:
  - `PROJECTS_STORAGE_KEY = '2fa-local.projects.v1'`
  - `normalizeProjectNames(values: unknown): string[]` — không phải mảng thì `[]`; phần tử không phải string bỏ qua; trim rồi cắt 48 ký tự; rỗng bỏ qua; khử trùng theo `toLowerCase()` giữ lần đầu.
  - `loadProjectNames(storage: Pick<Storage, 'getItem'>): string[]` — `getItem` ném lỗi, `null`, JSON hỏng đều thành `[]`; JSON hợp lệ qua `normalizeProjectNames`.
  - `saveProjectNames(storage: Pick<Storage, 'setItem'>, names: readonly string[]): void` — ghi `JSON.stringify(normalizeProjectNames(names))`; lỗi ghi ném `Error('Không thể lưu danh sách project. Hãy kiểm tra quyền lưu và dung lượng trình duyệt.')`.
  - `mergeProjectNames(existing: readonly string[], incoming: readonly string[]): string[]` — `normalizeProjectNames([...existing, ...incoming])` (casing của `existing` thắng).

- [ ] **Step 1: Write the failing tests**

Tạo `tests/projects.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PROJECTS_STORAGE_KEY, loadProjectNames, mergeProjectNames,
  normalizeProjectNames, saveProjectNames,
} from '../src/projects';

beforeEach(() => localStorage.clear());

describe('normalizeProjectNames', () => {
  it('trims, truncates, skips invalid entries and dedupes case-insensitively', () => {
    expect(normalizeProjectNames(['  Project A ', 'project a', 42, null, '   ', 'x'.repeat(60), 'Project B']))
      .toEqual(['Project A', 'x'.repeat(48), 'Project B']);
    expect(normalizeProjectNames('Project A')).toEqual([]);
    expect(normalizeProjectNames(null)).toEqual([]);
    expect(normalizeProjectNames({ 0: 'Project A' })).toEqual([]);
  });
});

describe('project name storage', () => {
  it('loads missing and corrupt storage as an empty list', () => {
    expect(loadProjectNames(localStorage)).toEqual([]);
    localStorage.setItem(PROJECTS_STORAGE_KEY, '{broken');
    expect(loadProjectNames(localStorage)).toEqual([]);
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify({ names: ['Project A'] }));
    expect(loadProjectNames(localStorage)).toEqual([]);
    expect(loadProjectNames({ getItem: () => { throw new DOMException('Blocked', 'SecurityError'); } })).toEqual([]);
  });

  it('roundtrips normalized names under its own key', () => {
    saveProjectNames(localStorage, ['  Project A ', 'project a', 'Project B']);
    expect(JSON.parse(localStorage.getItem(PROJECTS_STORAGE_KEY)!)).toEqual(['Project A', 'Project B']);
    expect(loadProjectNames(localStorage)).toEqual(['Project A', 'Project B']);
  });

  it('throws a storage error without overwriting existing names', () => {
    saveProjectNames(localStorage, ['Project A']);
    const failing = { setItem: () => { throw new DOMException('Full', 'QuotaExceededError'); } };
    expect(() => saveProjectNames(failing, ['Project B'])).toThrow('Không thể lưu danh sách project');
    expect(loadProjectNames(localStorage)).toEqual(['Project A']);
  });

  it('merges unions keeping existing casing and order first', () => {
    expect(mergeProjectNames(['Project A'], ['project a', 'Project B', ' Project C ']))
      .toEqual(['Project A', 'Project B', 'Project C']);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/projects.test.ts`
Expected: FAIL — module `../src/projects` chưa tồn tại.

- [ ] **Step 3: Implement `src/projects.ts`**

Viết đúng các export trên, không import gì từ `groups.ts`/`accounts.ts` (tự `toLowerCase()` khi khử trùng). `loadProjectNames` không bao giờ ném lỗi.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- tests/projects.test.ts`
Expected: PASS.

### Task 2: Nhóm sidebar và thao tác project hàng loạt trong `groups.ts`

**Files:**
- Modify: `src/groups.ts`
- Test: `tests/groups.test.ts`

**Interfaces:**
- Consumes: `Account` từ `accounts.ts`; `projectGroupKey` hiện có trong file.
- Produces:
  - `projectGroups(accounts: readonly Account[], registeredNames: readonly string[]): AccountGroup[]` — nhóm có tên: trước hết theo thứ tự `registeredNames` (trim, bỏ rỗng, khử trùng theo khóa; nhóm chưa có tài khoản vẫn xuất hiện với `accounts: []`, `name` lấy từ danh sách đã lưu), sau đó tên chỉ có trên tài khoản theo thứ tự xuất hiện đầu tiên (`name` là cách viết đầu tiên đã trim); nhóm `''` (`name: null`) chỉ thêm khi có tài khoản không project, luôn cuối. `groupAccounts(accounts)` giữ nguyên chữ ký, thành wrapper `projectGroups(accounts, [])`.
  - `validateProjectName(name: string, existingNames: readonly string[], ignoreKey?: string): string` — trả tên đã trim; ném `Error` với message `Tên project không được trống.` / `Project tối đa 48 ký tự.` / `Project đã tồn tại.` (trùng theo khóa, trừ khi khóa trùng bằng `ignoreKey`).
  - `addProject(accounts: readonly Account[], registeredNames: readonly string[], name: string): string[]` — validate theo hợp nhất các tên của `projectGroups(accounts, registeredNames)`, trả `[...registeredNames, trimmed]`.
  - `renameProject(accounts, registeredNames, fromKey: string, newName: string): { accounts: Account[]; projectNames: string[] }` — validate với `ignoreKey = fromKey` trên hợp nhất; `fromKey` không thuộc nhóm có tên nào thì ném `Error('Project không còn tồn tại.')`; tài khoản thuộc `fromKey` nhận `project = trimmed`; danh sách đã lưu thay tên tại chỗ nếu có, chưa có thì thêm vào cuối.
  - `clearProject(accounts, registeredNames, key: string): { accounts: Account[]; projectNames: string[] }` — `key` không thuộc nhóm có tên thì ném `Error('Project không còn tồn tại.')`; tài khoản thuộc `key` bị gỡ hẳn trường `project`; danh sách đã lưu lọc bỏ khóa đó.

- [ ] **Step 1: Write the failing tests**

Thêm vào `tests/groups.test.ts` (import thêm các hàm trên từ `../src/groups`):

```ts
describe('projectGroups', () => {
  it('puts registered projects first (including empty ones), then derived-only names, uncategorized last', () => {
    const accounts = [a('1', 'Project B'), a('2', 'project a'), a('3')];
    const groups = projectGroups(accounts, ['Project A', 'Empty']);
    expect(groups.map((g) => [g.key, g.name, g.accounts.map((x) => x.id)])).toEqual([
      ['project a', 'Project A', ['2']],
      ['empty', 'Empty', []],
      ['project b', 'Project B', ['1']],
      ['', null, ['3']],
    ]);
  });

  it('keeps groupAccounts behavior without registered names', () => {
    expect(groupAccounts([a('1', 'Project B')]).map((g) => g.name)).toEqual(['Project B']);
  });
});

describe('project name validation and bulk operations', () => {
  it('validates trimmed names against duplicates ignoring self', () => {
    expect(validateProjectName('  Alpha ', ['Beta'])).toBe('Alpha');
    expect(validateProjectName('alpha', ['Alpha'], 'alpha')).toBe('alpha');
    expect(() => validateProjectName('   ', [])).toThrow('không được trống');
    expect(() => validateProjectName('x'.repeat(49), [])).toThrow('48 ký tự');
    expect(() => validateProjectName('ALPHA', ['Alpha'])).toThrow('đã tồn tại');
  });

  it('adds a project name after checking derived names too', () => {
    expect(addProject([a('1', 'Derived')], ['Reg'], 'New')).toEqual(['Reg', 'New']);
    expect(() => addProject([a('1', 'Derived')], [], 'derived')).toThrow('đã tồn tại');
  });

  it('renames every account of a project and updates the registered list in place', () => {
    const accounts = [a('1', 'Project A'), a('2', 'project a'), a('3', 'Project B')];
    const renamed = renameProject(accounts, ['Project A', 'Project B'], 'project a', 'Alpha');
    expect(renamed.accounts.map((x) => x.project)).toEqual(['Alpha', 'Alpha', 'Project B']);
    expect(renamed.projectNames).toEqual(['Alpha', 'Project B']);
    expect(accounts.map((x) => x.project)).toEqual(['Project A', 'project a', 'Project B']);
  });

  it('registers a derived-only project when renaming it and renames empty registered projects', () => {
    const derived = renameProject([a('1', 'Derived')], [], 'derived', 'Alpha');
    expect(derived.projectNames).toEqual(['Alpha']);
    const empty = renameProject([a('1', 'Other')], ['Empty'], 'empty', 'Alpha');
    expect(empty.accounts.map((x) => x.project)).toEqual(['Other']);
    expect(empty.projectNames).toEqual(['Alpha']);
    expect(() => renameProject([], [], 'nope', 'Alpha')).toThrow('không còn tồn tại');
    expect(() => renameProject([a('1', 'A')], ['B'], 'a', 'b')).toThrow('đã tồn tại');
  });

  it('clears the project field from its accounts and removes the registered name', () => {
    const cleared = clearProject([a('1', 'Project A'), a('2')], ['Project A', 'Project B'], 'project a');
    expect(cleared.accounts).toEqual([a('1'), a('2')]);
    expect(cleared.accounts[0]).not.toHaveProperty('project');
    expect(cleared.projectNames).toEqual(['Project B']);
    expect(() => clearProject([], [], 'project a')).toThrow('không còn tồn tại');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/groups.test.ts`
Expected: FAIL — các hàm mới chưa tồn tại.

- [ ] **Step 3: Implement trong `src/groups.ts`**

- Viết `projectGroups` đúng thứ tự trên; đổi `groupAccounts` thành wrapper.
- `validateProjectName`, `addProject`, `renameProject`, `clearProject` đúng chữ ký và message ở Interfaces. Không mutate mảng/object đầu vào (map sang object mới cho tài khoản bị đổi; gỡ `project` bằng cách bỏ khóa khỏi bản sao).
- `renameProject`/`clearProject` xác định “tồn tại” từ `projectGroups(accounts, registeredNames)` (nhóm có `name !== null`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- tests/groups.test.ts`
Expected: PASS toàn bộ (kể cả các test cũ của `groupAccounts`).

### Task 3: `projects` trong export/import/link ở `share.ts`

**Files:**
- Modify: `src/share.ts`
- Test: `tests/share.test.ts`, `tests/share-url.test.ts`

**Interfaces:**
- Consumes: `normalizeProjectNames` từ Task 1.
- Produces:
  - `ExportPayload` thêm `projects?: string[]`.
  - `createExportPayload(accounts, now = new Date(), projects: readonly string[] = [])` — gồm `projects` đã chuẩn hoá chỉ khi không rỗng.
  - `serializeExport(accounts, now?, projects?)` và `encodeShareLink(baseUrl, accounts, now?, projects?)` truyền tiếp tham số thứ ba như trên (tham số `now` giữ nguyên vị trí hiện tại).
  - `ParsedImport` thêm `projectNames: string[]`; `parseImportPayload` đặt `projectNames: normalizeProjectNames(value.projects)` ở mọi đường trả về thành công (`projects` không phải mảng cho ra `[]`, tài khoản vẫn parse như cũ). `mergeAccounts` không đổi.

- [ ] **Step 1: Write the failing tests**

Trong `tests/share.test.ts`:
- Sửa các expectation `toEqual` của parse (test `accepts an export file and a raw storage backup`, `counts malformed rows…`, và nhánh rỗng của `enforces the entry and size limits`) thêm `projectNames: []`.
- Thêm vào `describe('export payload', …)`:

```ts
it('carries the registered project list on export and parses it tolerantly on import', () => {
  const payload = createExportPayload([first], new Date(), ['  Project A ', 'Empty', 'project a']);
  expect(payload.projects).toEqual(['Project A', 'Empty']);
  expect(createExportPayload([first])).not.toHaveProperty('projects');
  const parsed = parseImportText(JSON.stringify({
    version: 1,
    projects: ['Imported', 42, 'x'.repeat(60), 'imported', '  '],
    accounts: [{ email: 'p@example.com', secret: 'MY' }],
  }));
  expect(parsed).toMatchObject({ ok: true, value: { projectNames: ['Imported', 'x'.repeat(48)] } });
  const noList = parseImportText(JSON.stringify({
    version: 1, projects: 'Project A', accounts: [{ email: 'p@example.com', secret: 'MY' }],
  }));
  expect(noList).toMatchObject({ ok: true, value: { projectNames: [] } });
});
```

Trong `tests/share-url.test.ts`:
- Thêm `projectNames: []` vào expectation của test roundtrip gzip hiện có.
- Thêm một test mới trong `describe('share link encoding', …)`:

```ts
it('round-trips registered project names through a share link', async () => {
  const result = await encodeShareLink('', [first], undefined, ['Project A', 'Empty']);
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  const decoded = await decodeShareLink(hashOf(result.url));
  expect(decoded).toMatchObject({ ok: true, value: { projectNames: ['Project A', 'Empty'] } });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm run test -- tests/share.test.ts tests/share-url.test.ts`
Expected: FAIL ở các expectation mới.

- [ ] **Step 3: Implement trong `src/share.ts`**

- Import `normalizeProjectNames` từ `./projects`.
- Thêm `projects` vào `ExportPayload`, `createExportPayload`, `serializeExport`, `encodeShareLink` đúng chữ ký ở Interfaces (`encodeShareLink` gọi `createExportPayload(accounts, now, projects)`).
- Thêm `projectNames` vào `ParsedImport` và mọi literal trả về trong `parseImportPayload`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm run test -- tests/share.test.ts tests/share-url.test.ts`
Expected: PASS toàn bộ.

### Task 4: Sidebar + list phẳng theo project đang chọn trong `app.ts`/`styles.css`

**Files:**
- Modify: `src/app.ts`, `src/styles.css`
- Test: `tests/app.test.ts`

**Interfaces:**
- Consumes: `projectGroups`, `projectGroupKey` từ Task 2; `loadProjectNames`, `saveProjectNames`, `mergeProjectNames`, `PROJECTS_STORAGE_KEY` từ Task 1; `serializeExport`/`encodeShareLink`/`ParsedImport.projectNames` từ Task 3.
- Produces (hành vi UI mà test chốt):
  - Template: `<div class="app-layout">` bọc sidebar + panel; sidebar gồm `<div class="sidebar-header"><span class="eyebrow">PROJECTS</span><button id="manage-projects" class="secondary" type="button">Quản lý project</button></div>` và `<nav id="project-nav" class="project-nav" aria-label="Chọn project">` (Task 5 sẽ gắn hành vi cho nút quản lý).
  - Mỗi mục sidebar là `<button class="project-nav-item">` với text `${tên} · ${số} tài khoản`; “Tất cả tài khoản” dùng tổng số tài khoản; mục đang chọn mang `aria-current="true"`. Bấm mục đổi lựa chọn và render lại list.
  - State: `projectNames: string[]` nạp bằng `loadProjectNames(window.localStorage)` lúc khởi động; `selectedProjectKey: string | null = null` (`null` là Tất cả, `''` là chưa phân loại). Hàm nội bộ `renderSidebar(groups)` viết các nút từ `projectGroups(accounts, projectNames)`.
  - Bảng chỉ render tài khoản của mục đang chọn, không còn header nhóm/`hidden`/`data-group-key` trên hàng.

- [ ] **Step 1: Write the failing tests**

Thay toàn bộ `describe('project groups', …)` hiện có trong `tests/app.test.ts` bằng `describe('project sidebar', …)` (xoá 7 test collapse cũ). Import thêm `PROJECTS_STORAGE_KEY`, `loadProjectNames`, `saveProjectNames` từ `../src/projects`. Các helper `projected`, `accountRow` giữ lại tương tự bản cũ; thêm `sidebarButtons()`:

```ts
function sidebarButtons() {
  return [...root.querySelectorAll<HTMLButtonElement>('.project-nav-item')];
}
function sidebarButton(label: string) {
  return sidebarButtons().find((b) => b.textContent?.startsWith(label))!;
}
```

Các test (viết đủ thân như các test cũ trong file, assert đúng các giá trị này):

```ts
it('renders the sidebar with counts and all accounts flat by default', () => {
  mount([projected('a', 'Project A'), projected('b', 'project a'), projected('c', 'Project B'), projected('d')]);
  expect(sidebarButtons().map((b) => b.textContent)).toEqual([
    'Tất cả tài khoản · 4 tài khoản', 'Project A · 2 tài khoản',
    'Project B · 1 tài khoản', 'Chưa phân loại · 1 tài khoản',
  ]);
  expect(sidebarButtons()[0].getAttribute('aria-current')).toBe('true');
  expect([...root.querySelectorAll('tr[data-account-id]')].map((r) => r.dataset.accountId)).toEqual(['a', 'b', 'c', 'd']);
  expect(root.querySelector('.group-toggle')).toBeNull();
});

it('filters the flat list to the selected project and back', () => {
  mount([projected('a', 'Project A'), projected('c', 'Project B')]);
  sidebarButton('Project B').click();
  expect([...root.querySelectorAll('tr[data-account-id]')].map((r) => r.dataset.accountId)).toEqual(['c']);
  expect(sidebarButton('Project B').getAttribute('aria-current')).toBe('true');
  sidebarButton('Tất cả').click();
  expect(root.querySelectorAll('tr[data-account-id]')).toHaveLength(2);
});

it('shows a registered empty project as selectable and filters to its empty state', () => {
  saveProjectNames(localStorage, ['Empty']);
  mount([projected('a', 'Project A')]);
  expect(sidebarButton('Empty').textContent).toBe('Empty · 0 tài khoản');
  sidebarButton('Empty').click();
  expect(root.querySelectorAll('tr[data-account-id]')).toHaveLength(0);
  expect(root.querySelector('tbody')!.textContent).toContain('Chưa có tài khoản trong project này');
});

it('omits the uncategorized entry when every account has a project', () => {
  mount([projected('a', 'Project A')]);
  expect(sidebarButtons().some((b) => b.textContent?.startsWith('Chưa phân loại'))).toBe(false);
});

it('falls back to all accounts when the selected derived project disappears', () => {
  mount([projected('a', 'Project A'), projected('c', 'Project B')]);
  sidebarButton('Project B').click();
  external([projected('a', 'Project A')]);
  expect(sidebarButton('Tất cả').getAttribute('aria-current')).toBe('true');
  expect([...root.querySelectorAll('tr[data-account-id]')].map((r) => r.dataset.accountId)).toEqual(['a']);
});

it('adds an account into a registered empty project and selects that project', async () => {
  saveProjectNames(localStorage, ['Empty']);
  mount([projected('a', 'Project A')]);
  button('+ Thêm tài khoản').click();
  expect([...root.querySelectorAll<HTMLOptionElement>('#project-suggestions option')].map((o) => o.value)).toEqual(['Empty', 'Project A']);
  input('email').value = 'new@example.com'; input('secret').value = 'MY'; input('project').value = 'Empty';
  root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  expect(sidebarButton('Empty').getAttribute('aria-current')).toBe('true');
  expect(sidebarButton('Empty').textContent).toBe('Empty · 1 tài khoản');
  expect(root.querySelector('tbody')!.textContent).toContain('new@example.com');
});

it('keeps an invalid project focus behavior from the account form', async () => {
  mount([]);
  button('+ Thêm tài khoản').click();
  input('email').value = 'x@example.com'; input('secret').value = 'MY';
  input('project').value = 'x'.repeat(49);
  root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  expect(root.querySelector('#form-error')!.textContent).toContain('Project');
  expect(document.activeElement).toBe(input('project'));
});

it('does not delete an account whose project changed during confirmation', () => {
  // giữ nguyên test này từ bản collapse, chỉ đổi tên biến/body cho phù hợp projected()
});

it('imports registered project names even when every account is a duplicate', async () => {
  mount([account]);
  button('Chia sẻ').click();
  shareText().value = JSON.stringify({
    version: 1,
    projects: ['Imported Empty'],
    accounts: [{ email: account.email, secret: account.secret }],
  });
  button('Nhập từ nội dung').click();
  await settle();
  expect(loadProjectNames(localStorage)).toContain('Imported Empty');
  expect(sidebarButton('Imported Empty').textContent).toBe('Imported Empty · 0 tài khoản');
});

it('syncs sidebar changes from the projects storage key', () => {
  mount([projected('a', 'Project A')]);
  saveProjectNames(localStorage, ['External']);
  window.dispatchEvent(new StorageEvent('storage', { key: PROJECTS_STORAGE_KEY, storageArea: localStorage }));
  expect(sidebarButton('External').textContent).toBe('External · 0 tài khoản');
});
```

Lưu ý: `external()` helper hiện tại chỉ dispatch key tài khoản — phần fallback test dùng nó như cũ. `shareText()` helper nằm trong describe share hiện có; nếu nó nằm ngoài phạm vi thì định nghĩa lại tương tự (`root.querySelector('#import-text')`). Kiểm tra các test cũ ngoài describe này còn pass nguyên (đặc biệt `button('Sửa')` không được khớp nút sidebar — nút sidebar không có `aria-label` bắt đầu bằng “Sửa”).

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/app.test.ts`
Expected: FAIL — chưa có sidebar, collapse vẫn còn.

- [ ] **Step 3: Implement trong `src/app.ts` và `src/styles.css`**

Template/bố cục:
- Bọc panel hiện có trong `<div class="app-layout">` kèm `<aside class="project-sidebar" aria-label="Danh sách project">` đặt trước panel: header gồm eyebrow và `<button id="manage-projects" class="secondary" type="button">Quản lý project</button>`, rồi `<nav id="project-nav" class="project-nav" aria-label="Chọn project"></nav>`.

State và render:
- Thêm `projectNames` (nạp lúc khởi động bằng `loadProjectNames(window.localStorage)`) và `selectedProjectKey: string | null = null`; xoá `groupOpenState`.
- `renderSidebar(groups)`: tạo nút “Tất cả tài khoản” (khóa `null`), rồi mỗi group (kể cả nhóm rỗng đã lưu) với `textContent` đúng mẫu ở Interfaces; `aria-current="true"` chỉ trên nút đang chọn; click đặt `selectedProjectKey` rồi gọi `renderAccounts()`. Nhóm có `name === null` hiện “Chưa phân loại”.
- `renderAccounts`: tính `groups = projectGroups(accounts, projectNames)` một lần; nếu `selectedProjectKey !== null` mà không group nào có khóa đó thì đặt lại `null`; gọi `renderSidebar(groups)`; lọc `visible` theo lựa chọn; render phẳng như vòng lặp hàng hiện tại (bỏ `row.dataset.groupKey`, bỏ `row.hidden`); nhánh rỗng: `!accounts.length` giữ nguyên dòng hiện tại, ngược lại `visible.length === 0` hiện một hàng `td.empty` colspan 5 với text `Chưa có tài khoản trong project này. Bấm Thêm tài khoản để bắt đầu.`
- Finder khôi phục focus cuối `renderAccounts`: bỏ điều kiện `!rowElement.hidden` (không còn hàng ẩn), giữ fallback `addButton`.
- `populateProjectSuggestions(sourceAccounts, registeredNames)`: option từ `projectGroups(sourceAccounts, registeredNames)` có `name !== null`; `beginAdd`/`beginEdit` truyền `loadProjectNames(window.localStorage)` làm tham số hai.
- `onSubmit`: thay dòng ghi `groupOpenState` bằng `selectedProjectKey = projectGroupKey(saved.project);` trước `commit`.

Chia sẻ/import:
- `onCopyExport` và `onDownloadExport`: `serializeExport(accounts, undefined, projectNames)`; `onCopyShareLink`: `encodeShareLink(buildShareBaseUrl(window.location), accounts, undefined, projectNames)`.
- Thêm `pendingProjectNames: string[]` cạnh `pendingImport`; `previewLinkImport(entries, malformed, importedNames: readonly string[] = [])` lưu bản sao vào đó, `hideLinkPreview` xoá rỗng; `onApplyLink` truyền vào `importEntries(pendingImport, pendingMalformed, pendingProjectNames)`; `applyImportResult` truyền `result.value.projectNames`; nhánh `onStorage` gọi lại `previewLinkImport(pendingImport, pendingMalformed, pendingProjectNames)`.
- `importEntries(entries, malformed, importedNames: readonly string[] = [])`: sau khi `mergeAccounts` thành công, tính `mergedNames = mergeProjectNames(loadProjectNames(window.localStorage), importedNames)`; nếu `added > 0` thì `commit(...)` như hiện tại (thất bại thì dừng như cũ); nếu `mergedNames` khác `projectNames` thì `saveProjectNames(window.localStorage, mergedNames)` rồi gán `projectNames = mergedNames` và `renderAccounts()` — nếu lưu danh sách lỗi, vẫn coi nhập thành công nhưng message cuối thêm câu `Danh sách project chưa lưu được.` (đặt message lỗi bằng `setShareMessage(..., true)` sau message nhập hiện tại, giữ nguyên logic đếm trùng/lỗi).
- `onStorage`: nếu `event.key === PROJECTS_STORAGE_KEY` (và không phải key tài khoản): nạp lại `projectNames`, `renderAccounts()`, `announce('Danh sách project đã cập nhật từ tab khác.')` rồi return; nhánh key tài khoản/`null` hiện tại nạp thêm `projectNames = loadProjectNames(window.localStorage)` trước `renderAccounts()`.
- `updateShareAvailability`: thêm `manageProjectsButton.disabled = blocked;`.

CSS (`src/styles.css`):
- Xoá block `.project-group-row`/`.group-toggle`; thêm: `.app-layout { display:grid; grid-template-columns: 240px minmax(0,1fr); gap:16px; align-items:start; }`, `.project-sidebar` theo khuôn `.panel` (border, radius, nền trắng, bóng nhẹ, `padding:14px`), `.sidebar-header` flex space-between, `.project-nav` grid gap 6px margin-top 12px, `.project-nav-item` trong suốt canh trái padding 8px 10px radius 6px, hover nền `#f4fafc`, `[aria-current="true"]` nền `#e9f8fa` border `#bce4e9` màu `var(--green)` đậm.
- Trong media `max-width:720px` hiện có thêm: `.app-layout { grid-template-columns: 1fr; }`, `.project-nav { display:flex; overflow-x:auto; padding-bottom:4px; }`, `.project-nav-item { white-space: nowrap; }`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- tests/app.test.ts`
Expected: PASS toàn bộ file, gồm các test cũ ngoài describe project.

### Task 5: Dialog quản lý project trong `app.ts`/`styles.css`

**Files:**
- Modify: `src/app.ts`, `src/styles.css`
- Test: `tests/app.test.ts` (thêm vào `describe('project sidebar', …)`)

**Interfaces:**
- Consumes: mọi thứ của Task 1–4, đặc biệt `addProject`/`renameProject`/`clearProject` từ Task 2, `saveProjectNames` từ Task 1, `projectGroups` để dựng danh sách.
- Produces (hành vi UI mà test chốt):
  - `<dialog class="project-dialog">` đặt sau share dialog trong template, gồm form `#create-project-form` (input `#new-project-name` + nút submit “Thêm project”), `<div id="project-list">`, `<p id="project-message" role="status">`, `<p id="project-error" class="error" role="alert" hidden>`.
  - Mỗi dòng project: `<span class="project-row-name">`, `<span class="project-row-count">N tài khoản</span>`, nút `data-project-action="rename"` text “Đổi tên”, nút `data-project-action="delete"` text “Xoá”, đều mang `data-project-key`. Dòng đang đổi tên chứa `<input class="project-rename-input">` và nút `data-project-action="save"` “Lưu”, `data-project-action="cancel"` “Hủy” thay cho cụm tên/nút đổi tên.

- [ ] **Step 1: Write the failing tests**

Thêm vào `describe('project sidebar', …)` trong `tests/app.test.ts` (helper `sidebarButton`, `projected`, `accountRow` từ Task 4; thêm helper mở dialog quản lý):

```ts
function openProjectManager() {
  root.querySelector<HTMLButtonElement>('#manage-projects')!.click();
  return root.querySelector<HTMLDialogElement>('.project-dialog')!;
}
function projectDialogRow(name: string) {
  return [...root.querySelectorAll<HTMLElement>('.project-row')]
    .find((r) => r.querySelector('.project-row-name')?.textContent === name
      || r.querySelector<HTMLInputElement>('.project-rename-input')?.value === name)!;
}
```

Các test:

```ts
it('creates an empty project from the manager dialog', async () => {
  mount([projected('a', 'Project A')]);
  openProjectManager();
  input('new-project-name').value = '  Fresh  ';
  root.querySelector('#create-project-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  expect(loadProjectNames(localStorage)).toEqual(['Fresh']);
  expect(sidebarButton('Fresh').textContent).toBe('Fresh · 0 tài khoản');
  expect(input('new-project-name').value).toBe('');
  expect(root.querySelector('#project-message')!.textContent).toContain('Đã thêm project');
});

it('rejects a duplicate new project name and keeps the draft', async () => {
  mount([projected('a', 'Project A')]);
  openProjectManager();
  input('new-project-name').value = 'project a';
  root.querySelector('#create-project-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  expect(root.querySelector('#project-error')!.textContent).toContain('đã tồn tại');
  expect(input('new-project-name').value).toBe('project a');
  expect(loadProjectNames(localStorage)).toEqual([]);
});

it('renames a project everywhere and keeps the sidebar selection on it', async () => {
  mount([projected('a', 'Project A'), projected('b', 'Project B')]);
  sidebarButton('Project A').click();
  openProjectManager();
  projectDialogRow('Project A').querySelector<HTMLButtonElement>('[data-project-action="rename"]')!.click();
  root.querySelector<HTMLInputElement>('.project-rename-input')!.value = 'Alpha';
  root.querySelector<HTMLButtonElement>('[data-project-action="save"]')!.click();
  await settle();
  expect(loadAccounts(localStorage)).toMatchObject({ ok: true, accounts: [{ project: 'Alpha' }, { project: 'Project B' }] });
  expect(loadProjectNames(localStorage)).toEqual(['Alpha']);
  expect(sidebarButton('Alpha').getAttribute('aria-current')).toBe('true');
  expect(root.querySelector('tbody')!.textContent).toContain('a@example.com');
});

it('rejects renaming to an existing project and keeps the editing draft', async () => {
  mount([projected('a', 'Project A'), projected('b', 'Project B')]);
  openProjectManager();
  projectDialogRow('Project A').querySelector<HTMLButtonElement>('[data-project-action="rename"]')!.click();
  root.querySelector<HTMLInputElement>('.project-rename-input')!.value = 'project b';
  root.querySelector<HTMLButtonElement>('[data-project-action="save"]')!.click();
  await settle();
  expect(root.querySelector('#project-error')!.textContent).toContain('đã tồn tại');
  expect(root.querySelector<HTMLInputElement>('.project-rename-input')!.value).toBe('project b');
});

it('deletes a project by returning its accounts to uncategorized without deleting them', async () => {
  mount([projected('a', 'Project A'), projected('b', 'Project B')]);
  sidebarButton('Project A').click();
  openProjectManager();
  projectDialogRow('Project A').querySelector<HTMLButtonElement>('[data-project-action="delete"]')!.click();
  await settle();
  const loaded = loadAccounts(localStorage);
  expect(loaded).toEqual({ ok: true, accounts: [projected('a'), projected('b', 'Project B')] });
  expect(sidebarButtons().some((btn) => btn.textContent?.startsWith('Project A'))).toBe(false);
  expect(sidebarButton('Tất cả').getAttribute('aria-current')).toBe('true');
  expect(sidebarButton('Chưa phân loại').textContent).toBe('Chưa phân loại · 1 tài khoản');
});

it('keeps a project when deletion is cancelled', async () => {
  mount([projected('a', 'Project A')]);
  vi.mocked(window.confirm).mockReturnValueOnce(false);
  openProjectManager();
  projectDialogRow('Project A').querySelector<HTMLButtonElement>('[data-project-action="delete"]')!.click();
  await settle();
  expect(sidebarButton('Project A').textContent).toBe('Project A · 1 tài khoản');
});

it('deletes an empty registered project without touching accounts', async () => {
  saveProjectNames(localStorage, ['Empty']);
  mount([projected('a', 'Project A')]);
  openProjectManager();
  projectDialogRow('Empty').querySelector<HTMLButtonElement>('[data-project-action="delete"]')!.click();
  await settle();
  expect(loadProjectNames(localStorage)).toEqual([]);
  expect(loadAccounts(localStorage)).toEqual({ ok: true, accounts: [projected('a', 'Project A')] });
});

it('reports a stale rename instead of overwriting another tab change', async () => {
  mount([projected('a', 'Project A')]);
  openProjectManager();
  projectDialogRow('Project A').querySelector<HTMLButtonElement>('[data-project-action="rename"]')!.click();
  saveAccounts(localStorage, [projected('a', 'Other')]);
  root.querySelector<HTMLInputElement>('.project-rename-input')!.value = 'Alpha';
  root.querySelector<HTMLButtonElement>('[data-project-action="save"]')!.click();
  await settle();
  expect(root.querySelector('#project-error')!.textContent).toContain('không còn tồn tại');
  expect(loadAccounts(localStorage)).toEqual({ ok: true, accounts: [projected('a', 'Other')] });
});
```

Lưu ý: test xoá đặt `sidebarButton('Chưa phân loại')` — sau khi xoá Project A còn account `a` không project nên mục này xuất hiện; `projected('a')` không có `project` nên `toEqual` với storage đã gỡ field khớp.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/app.test.ts`
Expected: FAIL — chưa có dialog quản lý.

- [ ] **Step 3: Implement trong `src/app.ts` và `src/styles.css`**

Template (đặt sau share dialog, trước `</main>`):
- `<dialog class="project-dialog" aria-labelledby="projects-title">` với header (eyebrow `PROJECTS / MANAGE`, `h2#projects-title` “Quản lý project”, nút `.icon-button.close-projects` aria-label “Đóng quản lý project”), body `.project-manage-body` gồm form `#create-project-form` (label “Project mới”, hàng gồm `#new-project-name` và nút primary submit “Thêm project”), `<div id="project-list" class="project-list">`, `<p id="project-message" class="share-message" role="status" aria-live="polite">`, `<p id="project-error" class="error" role="alert" hidden>`.

Logic:
- Lấy element: `projectDialog`, `manageProjectsButton` (đã thêm ở Task 4), `closeProjectsButton`, `createProjectForm`, `newProjectNameInput`, `createProjectButton` (`#create-project-form [type=submit]`), `projectList`, `projectMessage`, `projectError`; state `editingProjectKey: string | null`, `projectOpener`.
- `showProjectError(message)` / `setProjectMessage(message)`: đặt text, toggle `hidden` của `#project-error` và class `is-error` của `#project-message` như `share-message` hiện tại; message thành công xoá lỗi và ngược lại.
- `renderProjectList()`: `groups = projectGroups(accounts, projectNames)` lấy nhóm có tên; mỗi nhóm một `.project-row` theo đúng cấu trúc ở Interfaces; dòng đang sửa (`group.key === editingProjectKey`) chứa input (value = tên nhóm) thay cho span tên và nút Đổi tên, kèm Lưu/Hủy; mọi nút sửa/xoá/lưu và nút submit tạo project mang `disabled` khi `readOnlyError` đang có.
- `persistProjectUpdate(nextAccounts: Account[] | null, nextNames: string[], successMessage: string): boolean`: nếu `nextAccounts` khác null thì `saveAccounts` trước — lỗi thì `showProjectError(message lỗi)` và dừng (không đổi state); thành công gán `accounts`. Sau đó `saveProjectNames` — lỗi vẫn gán `projectNames` trong bộ nhớ và render lại (hợp suy ra từ tài khoản giữ UI đúng) nhưng báo lỗi trong dialog và trả về `false`. Thành công đủ hai bước: `revision++; copyRequest++; editingProjectKey = null; renderAccounts(); renderProjectList(); setProjectMessage(successMessage);` trả `true`.
- Mở dialog: lưu opener, `editingProjectKey = null`, xoá message/lỗi, nạp lại `projectNames = loadProjectNames(window.localStorage)`, `renderProjectList()`, `showModal()` nếu chưa mở. Đóng (nút ×, `cancel` event như share dialog): đóng, xoá message/lỗi, focus về opener còn kết nối nếu không thì `manageProjectsButton`.
- Tạo project (submit `#create-project-form`): `freshAccounts()` + nạp tên mới nhất; thử `addProject(fresh, names, input.value)` — lỗi thì `showProjectError` và giữ nguyên input; thành công qua `persistProjectUpdate(null, nextNames, 'Đã thêm project.')`, xoá input chỉ khi trả về `true`.
- Click delegation trên `#project-list` theo `data-project-action`:
  - `rename`: `editingProjectKey = key; renderProjectList();` focus vào `.project-rename-input` vừa tạo.
  - `cancel`: `editingProjectKey = null; renderProjectList();` xoá lỗi.
  - `save`: đọc value từ input cùng hàng; `freshAccounts()` + tên mới nhất; thử `renameProject(...)` — lỗi thì `showProjectError` và giữ nguyên hàng đang sửa (không render lại list); rename không ném lỗi thì nếu `selectedProjectKey === key` đặt `selectedProjectKey = projectGroupKey(inputValue)` (`projectGroupKey` tự trim + lower-case nên bằng khóa của tên mới đã validate) rồi mới gọi `persistProjectUpdate` để lựa chọn đi theo tên mới trong lần render của persist.
  - `delete`: tìm group hiện tại trong `projectGroups(accounts, projectNames)`; xác nhận: số tài khoản 0 → `Xoá project ${name}?`; >0 → `Xoá project ${name}? ${count} tài khoản sẽ về Chưa phân loại.`; huỷ thì dừng. Sau xác nhận đọc lại mới cả hai (`freshAccounts()` lần hai như `deleteAccount`, tên nạp lại) rồi `clearProject(...)`; nếu `selectedProjectKey === key` đặt `null` trước persist; persist với message `Đã xoá project.`.
  - Mọi handler ghi đều dừng lặng nếu `freshAccounts()` trả `null` (đã có thông báo lỗi/account dialog tự xử lý như các luồng ghi hiện tại).
- `onStorage` (Task 4 đã thêm nhánh key project): khi `projectDialog.open`, đặt `editingProjectKey = null` và gọi `renderProjectList()` sau khi nạp lại dữ liệu — áp dụng cho cả nhánh key tài khoản.
- `updateShareAvailability`: thêm `createProjectButton.disabled = blocked` và `newProjectNameInput.disabled = blocked` (giữ đồng bộ với các nút export hiện có).
- Cleanup trong hàm huỷ của `mountApp`: gỡ listener của `#manage-projects`, `.close-projects`, `cancel` của project dialog, submit của `#create-project-form`, click delegation trên `#project-list`; đóng project dialog nếu đang mở.

CSS:
- `.project-dialog` cùng khuôn `.share-dialog` (`width: min(560px, calc(100% - 32px))`); `.project-manage-body { display:grid; gap:16px; padding:0 20px 20px; }`.
- Ghi đè form toàn cục cho form tạo: `.create-project-form { display:grid; gap:8px; padding:0; border:0; background:transparent; }` và `.create-project-row { display:flex; gap:8px; } .create-project-row input { flex:1; }`.
- `.project-list { display:grid; } .project-row { display:flex; align-items:center; gap:8px; padding:10px 0; border-top:1px solid #e3ecf0; } .project-row-name { flex:1; font-weight:600; overflow-wrap:anywhere; } .project-row-count { color:#758294; font-size:12px; white-space:nowrap; } .project-rename-input { flex:1; }` và nút hành động dùng lại `.secondary` với `.project-row .secondary { padding:6px 10px; }`.
- Mở rộng rule message hiện có: `#share-message` → `#share-message, #project-message` và `#share-message.is-error` → `#share-message.is-error, #project-message.is-error`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- tests/app.test.ts`
Expected: PASS toàn bộ file.

### Task 6: README và kiểm chứng toàn bộ

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: hành vi Task 1–5.
- Produces: README đúng với sidebar/danh sách project riêng; kết quả `typecheck`/`test`/`build` để bàn giao.

- [ ] **Step 1: Cập nhật README**

- Mục “Sử dụng”: bước 1 thêm “hoặc tạo trước project rỗng trong mục quản lý project”; thêm đoạn về sidebar (chọn project để lọc list phẳng, mặc định Tất cả, “Chưa phân loại”) và dialog quản lý project (thêm/đổi tên/xoá; xoá chỉ gỡ project khỏi tài khoản).
- Đoạn project sau đoạn label: sửa câu gom nhóm collapse thành mô tả sidebar + danh sách project lưu riêng ở key `2fa-local.projects.v1`, project rỗng hiện số lượng 0, dữ liệu hỏng của danh sách project không làm mất tài khoản.
- Mục “Nhập, xuất và chia sẻ”: schema JSON thêm `projects` cấp trên cùng; thêm quy tắc nhập: `projects` được chuẩn hoá và hợp vào danh sách hiện có kể cả khi tài khoản đều trùng, `projects` không phải mảng bị bỏ qua.
- Mục “Dữ liệu local”: thêm key `2fa-local.projects.v1` chứa mảng tên project, không có OTP/tài khoản, hỏng thì coi như rỗng.
- Mục “Cấu trúc”: thêm dòng `src/projects.ts`.
- Checklist kiểm tra thủ công: thay mục collapse bằng kiểm tra sidebar (đếm số, lọc theo project, aria-current), dialog quản lý bằng bàn phím, project rỗng, và viewport ~390px (sidebar thành hàng chip cuộn ngang).
- Sửa số file/test ở dòng trạng thái kiểm chứng theo kết quả thật của Step 2.

- [ ] **Step 2: Chạy kiểm chứng và cập nhật số liệu**

Run: `npm run typecheck && npm run test && npm run build`
Expected: cả ba pass. Cập nhật dòng trạng thái kiểm chứng trong README bằng số file và số test thật. Không tự deploy, không commit.

- [ ] **Step 3: Bàn giao**

Báo cáo: các file đã đổi, kết quả ba lệnh kiểm chứng, và lưu ý kiểm tra trình duyệt thật (sidebar/chip mobile, dialog quản lý bằng bàn phím, gợi ý datalist với project rỗng) chưa được thực hiện trong plan này, để người dùng tự chạy `npm run preview` như các mục chưa kiểm chứng trước đây của README.
