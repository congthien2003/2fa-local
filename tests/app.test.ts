import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountApp } from '../src/app';
import { STORAGE_KEY, loadAccounts, saveAccounts } from '../src/accounts';
import type { Account } from '../src/accounts';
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
  vi.stubGlobal('crypto', { randomUUID: () => '11111111-1111-4111-8111-111111111111' });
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
