import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountApp } from '../src/app';
import { STORAGE_KEY, loadAccounts, saveAccounts } from '../src/accounts';
import type { Account } from '../src/accounts';
import { PROJECTS_STORAGE_KEY, loadProjectNames, saveProjectNames } from '../src/projects';
import { decodeShareLink, encodeShareLink } from '../src/share';
import { generateTotp } from '../src/totp';

vi.mock('../src/totp', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/totp')>(),
  generateTotp: vi.fn(),
}));

const account: Account = { id: 'a', email: 'tester@example.com', secret: 'JBSWY3DPEHPK3PXP' };
const otp = vi.mocked(generateTotp);
let root: HTMLElement;
let dispose: (() => void) | undefined;
let writeText: ReturnType<typeof vi.fn>;
let uuidCount = 0;

function input(id: string): HTMLInputElement { return root.querySelector<HTMLInputElement>(`#${id}`)!; }
function button(text: string): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find((element) => element.textContent?.trim() === text
    || element.getAttribute('aria-label')?.startsWith(`${text} tài khoản`));
  if (!found) throw new Error(`Missing button: ${text}`);
  return found;
}
function submit(email = 'new@example.com', secret = 'MY') {
  if (!root.querySelector<HTMLDialogElement>('dialog')!.open) button('+ Thêm tài khoản').click();
  input('email').value = email;
  input('secret').value = secret;
  root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}
async function settle() { for (let i = 0; i < 12; i++) await Promise.resolve(); }
function mount(accounts?: Account[]) {
  if (accounts) saveAccounts(localStorage, accounts);
  dispose = mountApp(root);
}
function external(accounts: Account[] | null) {
  if (accounts) saveAccounts(localStorage, accounts); else localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, storageArea: localStorage }));
}

beforeEach(() => {
  // jsdom does not implement native modal focus trapping/top-layer behavior.
  // These shims cover app state only; keyboard trapping needs a real browser check.
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true, value: function (this: HTMLDialogElement) { this.open = true; },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true, value: function (this: HTMLDialogElement) { this.open = false; },
  });
  vi.useFakeTimers();
  vi.setSystemTime(30_000);
  localStorage.clear();
  root = document.createElement('div');
  document.body.append(root);
  otp.mockReset().mockImplementation(async (_secret, now) => String(Math.floor(now / 30_000)).padStart(6, '0'));
  writeText = vi.fn().mockResolvedValue(undefined);
  uuidCount = 0;
  vi.stubGlobal('crypto', {
    randomUUID: () => `11111111-1111-4111-8111-${String(++uuidCount).padStart(12, '0')}`,
  });
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  dispose?.();
  dispose = undefined;
  root.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('account UI', () => {
  it('starts empty, adds one account and preserves it after remount', async () => {
    mount();
    expect(root.textContent).toContain('Chưa có tài khoản');
    submit();
    await settle();
    expect(root.querySelector('tbody')!.textContent).toContain('new@example.com');
    expect(root.querySelector('tbody')!.textContent).toContain('MY');
    dispose!();
    dispose = mountApp(root);
    expect(root.querySelector('tbody')!.textContent).toContain('new@example.com');
  });

  it('validates input, edits in place, cancels edits, and confirms deletion', async () => {
    mount([account]);
    submit('invalid', 'MZ');
    expect(root.querySelector('#form-error')!.textContent).toContain('Email');
    button('Hủy').click();
    button('Sửa').click();
    expect(input('email').value).toBe(account.email);
    button('Hủy').click();
    expect(input('email').value).toBe('');
    button('Sửa').click();
    submit('edited@example.com', 'MY');
    expect(loadAccounts(localStorage)).toEqual({ ok: true, accounts: [{ ...account, email: 'edited@example.com', secret: 'MY' }] });
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    button('Xóa').click();
    expect(root.querySelectorAll('tr[data-account-id]')).toHaveLength(1);
    button('Xóa').click();
    await settle();
    expect(root.textContent).toContain('Chưa có tài khoản');
  });

  it('preserves email characters as text and rejects HTML in stored email', () => {
    mount([{ ...account, email: 'a&b@example.com' }]);
    expect(root.querySelector('tbody')!.textContent).toContain('a&b@example.com');
    expect(root.querySelector('tbody b')).toBeNull();
    external([{ ...account, email: '<img src=x onerror=alert(1)>@example.com' }]);
    expect(root.querySelector('tbody img')).toBeNull();
    expect(root.querySelector<HTMLButtonElement>('[type=submit]')!.disabled).toBe(true);
  });

  it('preserves an edit draft when deleting a different account', () => {
    mount([account, { id: 'b', email: 'other@example.com', secret: 'MY' }]);
    button('Sửa').click();
    input('secret').value = 'MY';
    const otherRow = root.querySelector('[data-account-id="b"]')!;
    [...otherRow.querySelectorAll('button')].find((element) => element.dataset.action === 'delete')!.click();
    expect(input('email').value).toBe(account.email);
    expect(input('secret').value).toBe('MY');
    expect(button('Lưu thay đổi')).toBeDefined();
    expect(loadAccounts(localStorage)).toEqual({ ok: true, accounts: [account] });
    submit(account.email, 'MY');
    expect(loadAccounts(localStorage)).toEqual({ ok: true, accounts: [{ ...account, secret: 'MY' }] });
  });

  it('preserves a new account draft when deleting an existing account', () => {
    mount([account]);
    button('+ Thêm tài khoản').click();
    input('email').value = 'draft@example.com';
    input('secret').value = 'MY';
    button('Xóa').click();
    expect(input('email').value).toBe('draft@example.com');
    expect(input('secret').value).toBe('MY');
    expect(button('+ Thêm tài khoản')).toBeDefined();
    expect(loadAccounts(localStorage)).toEqual({ ok: true, accounts: [] });
  });

  it('keeps form and list on a failed write and does not announce success', () => {
    mount([account]);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Full'); });
    submit();
    expect(input('email').value).toBe('new@example.com');
    expect(root.querySelectorAll('tr[data-account-id]')).toHaveLength(1);
    expect(root.querySelector('#form-error')!.textContent).toContain('Không thể lưu');
    expect(root.querySelector('[role=status]')!.textContent).not.toContain('Đã thêm');
  });

  it('locks writes for corrupt storage and preserves the original payload', () => {
    localStorage.setItem(STORAGE_KEY, '{broken');
    mount();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    submit();
    expect(root.querySelector<HTMLButtonElement>('[type=submit]')!.disabled).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).toBe('{broken');
    expect(setItem).not.toHaveBeenCalled();
  });

  it('cancels an edit on a storage event and locks writes if external data is corrupt', () => {
    mount([account]);
    button('Sửa').click();
    external([{ ...account, email: 'external@example.com' }]);
    expect(input('email').value).toBe('');
    expect(root.querySelector('[role=status]')!.textContent).toContain('tab khác');
    expect(root.querySelector('tbody')!.textContent).toContain('external@example.com');
    localStorage.setItem(STORAGE_KEY, '{broken');
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, storageArea: localStorage }));
    expect(root.querySelector<HTMLButtonElement>('[type=submit]')!.disabled).toBe(true);
  });
});

describe('OTP freshness and clipboard', () => {
  it('refreshes on focus and visibility changes after the system clock jumps', async () => {
    mount([account]);
    await settle();
    expect(root.querySelector('.otp')!.textContent).toBe('000 001');
    vi.setSystemTime(95_000);
    window.dispatchEvent(new Event('focus'));
    await settle();
    expect(root.querySelector('.otp')!.textContent).toBe('000 003');
    vi.setSystemTime(125_000);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(root.querySelector('.otp')!.textContent).toBe('000 004');
    expect(root.querySelector('#remaining')!.textContent).toBe('25');
  });

  it.each(['edit', 'delete'] as const)('discards a pending OTP after %s', async (action) => {
    let resolveOld!: (value: string) => void;
    otp.mockImplementationOnce(() => new Promise<string>((resolve) => { resolveOld = resolve; }));
    mount([account]);
    if (action === 'edit') {
      button('Sửa').click();
      submit(account.email, 'MY');
    } else button('Xóa').click();
    resolveOld('999999');
    await settle();
    expect(root.querySelector('tbody')!.textContent).not.toContain('999 999');
    if (action === 'edit') expect(root.querySelector('.otp')!.textContent).toBe('000 001');
    else expect(root.querySelectorAll('tr[data-account-id]')).toHaveLength(0);
  });

  it('recomputes a pending OTP that finishes in another time step', async () => {
    let finish!: (value: string) => void;
    otp.mockImplementationOnce(() => new Promise<string>((resolve) => { finish = resolve; }));
    mount([account]);
    vi.setSystemTime(60_000);
    finish('999999');
    await settle();
    expect(root.querySelector('.otp')!.textContent).toBe('000 002');
  });

  it('copies the current counter rather than the displayed stale code', async () => {
    mount([account]);
    await settle();
    vi.setSystemTime(60_000);
    (root.querySelector('.otp') as HTMLButtonElement).click();
    await settle();
    expect(writeText).toHaveBeenCalledWith('000002');
    expect(root.querySelector('[role=status]')!.textContent).toContain('Đã copy');
  });

  it('retries copy generation across a boundary and cancels it after account deletion', async () => {
    mount([account]);
    await settle();
    let finish!: (value: string) => void;
    otp.mockImplementationOnce(() => new Promise<string>((resolve) => { finish = resolve; }));
    (root.querySelector('.otp') as HTMLButtonElement).click();
    vi.setSystemTime(60_000);
    finish('000001');
    await settle();
    expect(writeText).toHaveBeenCalledWith('000002');
    writeText.mockClear();
    otp.mockImplementationOnce(() => new Promise<string>((resolve) => { finish = resolve; }));
    (root.querySelector('.otp') as HTMLButtonElement).click();
    button('Xóa').click();
    finish('000002');
    await settle();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('reports clipboard rejection without a success notification', async () => {
    mount([account]);
    await settle();
    writeText.mockRejectedValueOnce(new Error('Denied'));
    (root.querySelector('.otp') as HTMLButtonElement).click();
    await settle();
    expect(root.querySelector('#form-error')!.textContent).toContain('Không thể copy');
    expect(root.querySelector('[role=status]')!.textContent).not.toContain('Đã copy');
  });

  it('reports expiration instead of success when the clipboard write crosses a boundary', async () => {
    mount([account]);
    await settle();
    let finishWrite!: () => void;
    writeText.mockImplementationOnce(() => new Promise<void>((resolve) => { finishWrite = resolve; }));
    (root.querySelector('.otp') as HTMLButtonElement).click();
    await settle();
    expect(writeText).toHaveBeenCalledWith('000001');
    vi.setSystemTime(60_000);
    finishWrite();
    await settle();
    expect(root.querySelector('#form-error')!.textContent).toContain('hết hạn');
    expect(root.querySelector('[role=status]')!.textContent).not.toContain('Đã copy');
    expect(root.querySelector('.otp')!.textContent).toBe('000 002');
  });

  it('stops timers and pending results after unmount', async () => {
    let finish!: (value: string) => void;
    otp.mockImplementationOnce(() => new Promise<string>((resolve) => { finish = resolve; }));
    mount([account]);
    const before = root.textContent;
    dispose!();
    finish('999999');
    await vi.advanceTimersByTimeAsync(31_000);
    expect(root.textContent).toBe(before);
  });
});


describe('label UI and interaction feedback', () => {
  it('adds, reloads, edits, cancels and clears a label in the last cell', () => {
    mount();
    button('+ Thêm tài khoản').click();
    input('label').value = '  UAT  ';
    submit();
    expect(root.querySelector('tbody tr td:last-child .account-label')!.textContent).toBe('UAT');
    dispose!();
    dispose = mountApp(root);
    button('Sửa').click();
    expect(input('label').value).toBe('UAT');
    expect(root.querySelector('tr.is-editing')).not.toBeNull();
    input('label').value = 'Draft';
    button('Hủy').click();
    expect(input('label').value).toBe('');
    expect(root.querySelector('tr.is-editing')).toBeNull();
    button('Sửa').click();
    input('label').value = 'Production';
    submit();
    expect(root.querySelector('.account-label')!.textContent).toBe('Production');
    button('Sửa').click();
    input('label').value = '';
    submit();
    expect(root.querySelector('.account-label')).toBeNull();
  });

  it('renders full label text without tooltips or a keyboard tab stop', () => {
    const label = '<img src=x onerror=alert(1)>';
    mount([{ ...account, label }]);
    const badge = root.querySelector<HTMLElement>('.account-label')!;
    expect(badge.textContent).toBe(label);
    expect(badge.hasAttribute('title')).toBe(false);
    expect(badge.hasAttribute('tabindex')).toBe(false);
    expect(root.querySelector('.label-tooltip')).toBeNull();
    expect(root.querySelector('tbody img')).toBeNull();
  });

  it('focuses invalid labels and keeps the draft on validation failure', () => {
    mount();
    button('+ Thêm tài khoản').click();
    input('label').value = 'x'.repeat(49);
    submit();
    expect(document.activeElement).toBe(input('label'));
    expect(input('label').getAttribute('aria-invalid')).toBe('true');
    expect(input('email').value).toBe('new@example.com');
    expect(root.querySelector('.account-label')).toBeNull();
  });

  it('syncs label changes from another tab and preserves label drafts when deleting another row', () => {
    mount([account, { id: 'b', email: 'other@example.com', secret: 'MY' }]);
    button('Sửa').click();
    input('label').value = 'Draft';
    root.querySelector<HTMLButtonElement>('[data-account-id="b"] [aria-label^="Xóa"]')!.click();
    expect(input('label').value).toBe('Draft');
    external([{ ...account, label: 'External' }]);
    expect(input('label').value).toBe('');
    expect(root.querySelector('.account-label')!.textContent).toBe('External');
  });

  it('does not delete an account whose label changed during confirmation', () => {
    mount([account]);
    vi.mocked(window.confirm).mockImplementationOnce(() => {
      saveAccounts(localStorage, [{ ...account, label: 'Changed' }]);
      return true;
    });
    button('Xóa').click();
    expect(loadAccounts(localStorage)).toEqual({ ok: true, accounts: [{ ...account, label: 'Changed' }] });
    expect(root.querySelector('#form-error')!.textContent).toContain('đã thay đổi');
  });

  it('shows temporary copy feedback without replacing digits and removes it at expiry', async () => {
    mount([account]);
    await settle();
    const otpButton = root.querySelector<HTMLButtonElement>('.otp')!;
    otpButton.click();
    await settle();
    expect(otpButton.classList.contains('is-copied')).toBe(true);
    expect(otpButton.textContent).toBe('000 001');
    await vi.advanceTimersByTimeAsync(1400);
    expect(otpButton.classList.contains('is-copied')).toBe(false);
  });

  it('does not show successful feedback on rejected or expired clipboard writes', async () => {
    mount([account]);
    await settle();
    const otpButton = root.querySelector<HTMLButtonElement>('.otp')!;
    writeText.mockRejectedValueOnce(new Error('Denied'));
    otpButton.click();
    await settle();
    expect(otpButton.classList.contains('is-copied')).toBe(false);
    writeText.mockImplementationOnce(async () => { vi.setSystemTime(60_000); });
    otpButton.click();
    await settle();
    expect(otpButton.classList.contains('is-copied')).toBe(false);
    expect(root.querySelector('#form-error')!.textContent).toContain('hết hạn');
  });

  it('clears copy feedback timers on unmount and marks the last five seconds', async () => {
    mount([account]);
    await settle();
    root.querySelector<HTMLButtonElement>('.otp')!.click();
    await settle();
    vi.setSystemTime(55_000);
    window.dispatchEvent(new Event('focus'));
    expect(root.querySelector('.timer.is-urgent')).not.toBeNull();
    dispose!();
    expect(root.querySelector('.is-copied')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});


describe('account modal', () => {
  it('opens add mode, focuses email and closes after saving', () => {
    mount();
    const dialog = root.querySelector<HTMLDialogElement>('dialog')!;
    expect(dialog.open).toBe(false);
    button('+ Thêm tài khoản').click();
    expect(dialog.open).toBe(true);
    expect(document.activeElement).toBe(input('email'));
    expect(root.querySelector('#dialog-title')!.textContent).toBe('Thêm tài khoản');
    submit();
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(root.querySelector('#add-account'));
  });

  it.each(['cancel', 'close', 'escape'])('discards the draft through %s and restores focus', (method) => {
    mount([account]);
    const trigger = button('Sửa');
    trigger.click();
    const dialog = root.querySelector<HTMLDialogElement>('dialog')!;
    expect(root.querySelector('#dialog-title')!.textContent).toBe('Cập nhật tài khoản');
    input('label').value = 'Unsaved';
    if (method === 'cancel') button('Hủy').click();
    else if (method === 'close') root.querySelector<HTMLButtonElement>('.close-dialog')!.click();
    else dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(dialog.open).toBe(false);
    expect(input('label').value).toBe('');
    expect(document.activeElement).toBe(trigger);
    expect(loadAccounts(localStorage)).toEqual({ ok: true, accounts: [account] });
  });

  it('keeps modal and draft on failed writes, then restores focus to the rerendered edit icon on success', () => {
    mount([account]);
    button('Sửa').click();
    input('label').value = 'Updated';
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Full'); });
    submit(account.email, account.secret);
    expect(root.querySelector<HTMLDialogElement>('dialog')!.open).toBe(true);
    expect(input('label').value).toBe('Updated');
    expect(root.querySelector('#dialog-error')!.textContent).toContain('Không thể lưu');
    write.mockRestore();
    submit(account.email, account.secret);
    expect(root.querySelector<HTMLDialogElement>('dialog')!.open).toBe(false);
    expect(document.activeElement).toBe(button('Sửa'));
    expect(button('Sửa').querySelector('svg')).not.toBeNull();
    expect(button('Xóa').textContent).toBe('');
  });

  it('closes the modal when storage changes and shows errors outside the modal', () => {
    mount([account]);
    button('Sửa').click();
    external([{ ...account, label: 'Changed' }]);
    expect(root.querySelector<HTMLDialogElement>('dialog')!.open).toBe(false);
    localStorage.setItem(STORAGE_KEY, '{broken');
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, storageArea: localStorage }));
    expect(root.querySelector<HTMLButtonElement>('#add-account')!.disabled).toBe(true);
    expect(root.querySelector<HTMLElement>('#form-error')!.hidden).toBe(false);
  });
});

describe('share dialog and import', () => {
  const importedJson = (list: unknown[]) => JSON.stringify({ app: '2fa-local', version: 1, accounts: list });
  const share = () => root.querySelector<HTMLDialogElement>('.share-dialog')!;
  const shareText = () => root.querySelector<HTMLTextAreaElement>('#import-text')!;
  const shareMessage = () => root.querySelector<HTMLParagraphElement>('#share-message')!;
  const shareControl = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const previewCount = () => root.querySelector<HTMLParagraphElement>('#link-preview-count')!;

  it('opens the dialog and only enables export when accounts exist', () => {
    mount();
    button('Chia sẻ').click();
    expect(share().open).toBe(true);
    for (const id of ['#download-export', '#copy-export', '#copy-link']) {
      expect(shareControl<HTMLButtonElement>(id).disabled).toBe(true);
    }
    expect(shareControl<HTMLButtonElement>('#apply-text').disabled).toBe(false);
    dispose!();
    mount([account]);
    button('Chia sẻ').click();
    expect(shareControl<HTMLButtonElement>('#copy-link').disabled).toBe(false);
    shareControl<HTMLButtonElement>('.close-share').click();
    expect(share().open).toBe(false);
  });

  it('copies the JSON export and a decodable share link', async () => {
    mount([account]);
    button('Chia sẻ').click();
    button('Copy JSON').click();
    await settle();
    expect(writeText).toHaveBeenLastCalledWith(expect.stringContaining('"email": "tester@example.com"'));
    expect(shareMessage().textContent).toContain('Đã copy JSON');

    button('Copy link chia sẻ').click();
    await settle();
    const link = writeText.mock.calls.at(-1)![0] as string;
    expect(link).toContain('#import=');
    expect(shareMessage().textContent).toContain('Đã copy link');
    await expect(decodeShareLink(link.slice(link.indexOf('#')))).resolves.toMatchObject({
      ok: true, value: { entries: [{ email: account.email, secret: account.secret }] },
    });
  });

  it('downloads the export file and revokes the object url', () => {
    const createObjectURL = vi.fn(() => 'blob:test');
    const revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    mount([account]);
    button('Chia sẻ').click();
    button('Tải file JSON').click();
    expect(click).toHaveBeenCalledTimes(1);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(shareMessage().textContent).toContain('Đã tải file');
    vi.runOnlyPendingTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test');
  });

  it('reports clipboard failures without claiming success', async () => {
    mount([account]);
    button('Chia sẻ').click();
    writeText.mockRejectedValueOnce(new Error('Denied'));
    button('Copy JSON').click();
    await settle();
    expect(shareMessage().textContent).toContain('Không thể copy');
    expect(shareMessage().classList.contains('is-error')).toBe(true);
  });

  it('merges pasted data once and reports added, duplicate and invalid counts', async () => {
    mount([account]);
    const write = vi.spyOn(Storage.prototype, 'setItem');
    button('Chia sẻ').click();
    shareText().value = importedJson([
      { email: account.email, secret: account.secret },
      { email: 'new@example.com', secret: 'MY' },
      { email: 'broken', secret: 'MY' },
    ]);
    button('Nhập từ nội dung').click();
    await settle();
    expect(shareMessage().textContent).toContain('thêm 1');
    expect(shareMessage().textContent).toContain('bỏ qua 1 trùng');
    expect(shareMessage().textContent).toContain('1 dòng lỗi');
    expect(write).toHaveBeenCalledTimes(1);
    const stored = loadAccounts(localStorage);
    expect(stored.ok && stored.accounts.map((item) => [item.email, item.secret]))
      .toEqual([[account.email, account.secret], ['new@example.com', 'MY']]);
  });

  it('keeps storage untouched when pasted content is invalid', async () => {
    mount([account]);
    const write = vi.spyOn(Storage.prototype, 'setItem');
    button('Chia sẻ').click();
    shareText().value = '{broken';
    button('Nhập từ nội dung').click();
    await settle();
    expect(shareMessage().textContent).toContain('JSON');
    expect(shareMessage().classList.contains('is-error')).toBe(true);
    expect(write).not.toHaveBeenCalled();
    expect(root.querySelectorAll('tr[data-account-id]')).toHaveLength(1);
  });

  it('imports a chosen JSON file and resets the file input', async () => {
    mount([account]);
    button('Chia sẻ').click();
    const file = new File([importedJson([{ email: 'file@example.com', secret: 'MY' }])], 'data.json', { type: 'application/json' });
    const input = shareControl<HTMLInputElement>('#import-file');
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));
    await settle();
    expect(root.querySelector('tbody')!.textContent).toContain('file@example.com');
    expect(input.value).toBe('');
  });

  it('blocks import actions while storage is locked', () => {
    localStorage.setItem(STORAGE_KEY, '{broken');
    mount();
    button('Chia sẻ').click();
    expect(shareControl<HTMLButtonElement>('#apply-text').disabled).toBe(true);
    expect(shareControl<HTMLInputElement>('#import-file').disabled).toBe(true);
    expect(shareControl<HTMLButtonElement>('#copy-link').disabled).toBe(true);
  });

  it('previews a shared link without writing and imports only after confirmation', async () => {
    const link = await encodeShareLink('', [account, { id: 'b', email: 'other@example.com', secret: 'MY' }]);
    if (!link.ok) throw new Error(link.message);
    window.location.hash = link.url.slice(link.url.indexOf('#'));
    mount();
    await settle();
    expect(window.location.hash).toBe('');
    expect(share().open).toBe(true);
    expect(previewCount().textContent).toContain('thêm 2');
    expect(document.activeElement).toBe(shareControl<HTMLButtonElement>('#apply-link'));
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    button('Nhập từ link').click();
    await settle();
    expect(root.querySelectorAll('tr[data-account-id]')).toHaveLength(2);
    expect(root.querySelector('#link-preview')!.hasAttribute('hidden')).toBe(true);
    expect(shareMessage().textContent).toContain('thêm 2');
    expect(window.location.hash).toBe('');
  });

  it('discards a shared link when the user skips it', async () => {
    const link = await encodeShareLink('', [account]);
    if (!link.ok) throw new Error(link.message);
    window.location.hash = link.url.slice(link.url.indexOf('#'));
    mount();
    await settle();
    button('Bỏ qua').click();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(root.querySelector('#link-preview')!.hasAttribute('hidden')).toBe(true);
    expect(shareMessage().textContent).toContain('Đã bỏ qua');
  });

  it('reacts to a link opened in an already mounted tab', async () => {
    mount();
    const link = await encodeShareLink('', [account]);
    if (!link.ok) throw new Error(link.message);
    window.location.hash = link.url.slice(link.url.indexOf('#'));
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await settle();
    expect(share().open).toBe(true);
    expect(window.location.hash).toBe('');
    button('Nhập từ link').click();
    await settle();
    expect(root.querySelectorAll('tr[data-account-id]')).toHaveLength(1);
  });

  it('renders imported labels as text instead of markup', async () => {
    mount();
    button('Chia sẻ').click();
    shareText().value = importedJson([{ email: 'x@example.com', secret: 'MY', label: '<img src=x onerror=alert(1)>' }]);
    button('Nhập từ nội dung').click();
    await settle();
    expect(root.querySelector('.account-label')!.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(root.querySelector('tbody img')).toBeNull();
  });

  it('keeps pasted JSON on the JSON path even when a label contains import=', async () => {
    mount();
    button('Chia sẻ').click();
    shareText().value = importedJson([{ email: 'label@example.com', secret: 'MY', label: 'see import=1j.abc' }]);
    button('Nhập từ nội dung').click();
    await settle();
    expect(root.querySelectorAll('tr[data-account-id]')).toHaveLength(1);
    expect(root.querySelector('.account-label')!.textContent).toBe('see import=1j.abc');
  });

  it('imports from a pasted https share link', async () => {
    const link = await encodeShareLink('https://2fa.example.com/', [account]);
    if (!link.ok) throw new Error(link.message);
    mount();
    button('Chia sẻ').click();
    shareText().value = link.url;
    button('Nhập từ nội dung').click();
    await settle();
    expect(root.querySelectorAll('tr[data-account-id]')).toHaveLength(1);
    expect(shareMessage().textContent).toContain('thêm 1');
  });
});

describe('project sidebar', () => {
  const projected = (id: string, project?: string, extra: Partial<Account> = {}): Account =>
    ({ id, email: `${id}@example.com`, secret: 'MY', ...(project ? { project } : {}), ...extra });

  function sidebarButtons() {
    return [...root.querySelectorAll<HTMLButtonElement>('.project-nav-item')];
  }
  function sidebarButton(label: string) {
    return sidebarButtons().find((b) => b.textContent?.startsWith(label)
      || (label === 'Tất cả' && b.dataset.navKind === 'all'))!;
  }
  function shareText() {
    return root.querySelector<HTMLTextAreaElement>('#import-text')!;
  }
  function openProjectManager() {
    root.querySelector<HTMLButtonElement>('#manage-projects')!.click();
    return root.querySelector<HTMLDialogElement>('.project-dialog')!;
  }
  function projectDialogRow(name: string) {
    return [...root.querySelectorAll<HTMLElement>('.project-row')]
      .find((r) => r.querySelector('.project-row-name')?.textContent === name
        || r.querySelector<HTMLInputElement>('.project-rename-input')?.value === name)!;
  }

  it('renders the sidebar with counts and all accounts flat by default', () => {
    mount([projected('a', 'Project A'), projected('b', 'project a'), projected('c', 'Project B'), projected('d')]);
    expect(sidebarButtons().map((b) => b.textContent)).toEqual([
      '4 tài khoản', 'Project A2',
      'Project B1', 'Chưa phân loại1',
    ]);
    expect(sidebarButtons()[0].getAttribute('aria-current')).toBe('true');
    expect(sidebarButtons()[0].getAttribute('aria-label')).toBe('Tất cả tài khoản · 4 tài khoản');
    expect([...root.querySelectorAll('.project-count-badge')].map((b) => b.textContent)).toEqual(['2', '1', '1']);
    expect(sidebarButton('Project A').getAttribute('aria-label')).toBe('Project A · 2 tài khoản');
    expect([...root.querySelectorAll<HTMLTableRowElement>('tr[data-account-id]')].map((r) => r.dataset.accountId)).toEqual(['a', 'b', 'c', 'd']);
    expect(root.querySelector('.group-toggle')).toBeNull();
  });

  it('filters the flat list to the selected project and back', () => {
    mount([projected('a', 'Project A'), projected('c', 'Project B')]);
    sidebarButton('Project B').click();
    expect([...root.querySelectorAll<HTMLTableRowElement>('tr[data-account-id]')].map((r) => r.dataset.accountId)).toEqual(['c']);
    expect(sidebarButton('Project B').getAttribute('aria-current')).toBe('true');
    sidebarButton('Tất cả').click();
    expect(root.querySelectorAll('tr[data-account-id]')).toHaveLength(2);
  });

  it('shows a registered empty project as selectable and filters to its empty state', () => {
    saveProjectNames(localStorage, ['Empty']);
    mount([projected('a', 'Project A')]);
    expect(sidebarButton('Empty').textContent).toBe('Empty0');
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
    expect([...root.querySelectorAll<HTMLTableRowElement>('tr[data-account-id]')].map((r) => r.dataset.accountId)).toEqual(['a']);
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
    expect(sidebarButton('Empty').querySelector('.project-count-badge')?.textContent).toBe('1');
    expect(root.querySelector('tbody')!.textContent).toContain('new@example.com');
    root.querySelector<HTMLButtonElement>('tr[data-account-id] [aria-label^="Sửa"]')!.click();
    expect(input('project').value).toBe('Empty');
    input('project').value = 'Project A';
    root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();
    expect(sidebarButton('Project A').getAttribute('aria-current')).toBe('true');
    expect(root.querySelector('tbody')!.textContent).toContain('new@example.com');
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

  it('renders a markup-like project name as text in the sidebar', () => {
    mount([projected('a', '<img src=x onerror=alert(1)>')]);
    expect(sidebarButtons().some((b) => b.textContent?.includes('<img src=x onerror=alert(1)>'))).toBe(true);
    expect(root.querySelector('tbody img')).toBeNull();
    expect(root.querySelector('.project-sidebar img')).toBeNull();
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
    expect(sidebarButton('Imported Empty').querySelector('.project-count-badge')?.textContent).toBe('0');
  });

  it('syncs sidebar changes from the projects storage key', () => {
    mount([projected('a', 'Project A')]);
    saveProjectNames(localStorage, ['External']);
    window.dispatchEvent(new StorageEvent('storage', { key: PROJECTS_STORAGE_KEY, storageArea: localStorage }));
    expect(sidebarButton('External').querySelector('.project-count-badge')?.textContent).toBe('0');
  });

  it('creates an empty project from the manager dialog', async () => {
    mount([projected('a', 'Project A')]);
    openProjectManager();
    input('new-project-name').value = '  Fresh  ';
    root.querySelector('#create-project-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();
    expect(loadProjectNames(localStorage)).toEqual(['Fresh']);
    expect(sidebarButton('Fresh').querySelector('.project-count-badge')?.textContent).toBe('0');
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
    expect(loadAccounts(localStorage)).toEqual({ ok: true, accounts: [projected('a'), projected('b', 'Project B')] });
    expect(sidebarButtons().some((btn) => btn.textContent?.startsWith('Project A'))).toBe(false);
    expect(sidebarButton('Tất cả').getAttribute('aria-current')).toBe('true');
    expect(sidebarButton('Chưa phân loại').querySelector('.project-count-badge')?.textContent).toBe('1');
  });

  it('keeps a project when deletion is cancelled', async () => {
    mount([projected('a', 'Project A')]);
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    openProjectManager();
    projectDialogRow('Project A').querySelector<HTMLButtonElement>('[data-project-action="delete"]')!.click();
    await settle();
    expect(sidebarButton('Project A').querySelector('.project-count-badge')?.textContent).toBe('1');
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

  it('renders a fixed OTP column with one chip per visible account', async () => {
    mount([projected('a', 'Project A'), projected('b', 'Project B')]);
    expect(root.querySelector('table colgroup .col-otp')).not.toBeNull();
    expect(root.querySelectorAll('td.account-email')).toHaveLength(2);
    expect(root.querySelectorAll('td.otp-cell')).toHaveLength(2);
    expect(root.querySelector('th.otp-heading')?.textContent).toBe('MÃ OTP');
    await settle();
    const chip = root.querySelector<HTMLButtonElement>('.otp')!;
    expect(chip.textContent?.trim()).toMatch(/^\d{3} \d{3}$/);
  });

  it('exports registered projects even when there are no accounts', async () => {
    saveProjectNames(localStorage, ['Empty']);
    mount([]);
    button('Chia sẻ').click();
    expect(root.querySelector<HTMLButtonElement>('#download-export')!.disabled).toBe(false);
    button('Copy JSON').click();
    await settle();
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('"Empty"'));
  });

  it('does not clear a project when its accounts changed during deletion confirmation', async () => {
    mount([projected('a', 'Project A')]);
    openProjectManager();
    vi.mocked(window.confirm).mockImplementationOnce(() => {
      saveAccounts(localStorage, [projected('a', 'Project A'), projected('b', 'Project A')]);
      return true;
    });
    projectDialogRow('Project A').querySelector<HTMLButtonElement>('[data-project-action="delete"]')!.click();
    await settle();
    expect(root.querySelector('#project-error')!.textContent).toContain('đã thay đổi');
    expect(loadAccounts(localStorage)).toEqual({
      ok: true,
      accounts: [projected('a', 'Project A'), projected('b', 'Project A')],
    });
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
});
