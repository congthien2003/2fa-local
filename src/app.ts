import {
  AccountValidationError, STORAGE_KEY, addAccount, loadAccounts,
  removeAccount, saveAccounts, updateAccount,
} from './accounts';
import type { Account, AccountInput, LoadResult } from './accounts';
import { groupAccounts, projectGroupKey } from './groups';
import {
  MAX_IMPORT_BYTES, SHARE_PARAM, buildShareBaseUrl, decodeShareLink, encodeShareLink,
  mergeAccounts, parseImportText, serializeExport,
} from './share';
import type { ParsedImport, Result } from './share';
import { formatOtp, generateTotp, getTimeStep } from './totp';

export function mountApp(root: HTMLElement): () => void {
  // This template is constant. Account values are assigned with textContent/value only.
  root.innerHTML = `
    <main>
      <div class="eyebrow">LOCAL / AUTHENTICATOR</div>
      <header class="page-header">
        <div><h1>2FA Local<span class="accent">.</span></h1><p>Các tài khoản test, ở cùng một chỗ.</p></div>
        <span class="badge"><span class="dot"></span>Lưu trên trình duyệt</span>
      </header>
      <section class="panel" aria-label="Quản lý tài khoản 2FA">
        <div class="list-header"><span class="eyebrow">ACCOUNTS</span><div class="list-actions"><button id="open-share" class="secondary" type="button">Chia sẻ</button><button id="add-account" class="primary" type="button">+ Thêm tài khoản</button></div></div>
        <div class="toolbar">
          <span class="count">Tài khoản <span class="count-value">/ <span id="account-count">0</span></span></span>
          <span class="timer"><span class="dot"></span><span>Đổi mã sau <span id="remaining">30</span> giây</span><span class="timer-track" aria-hidden="true"><span class="timer-fill"></span></span></span>
        </div>
        <div class="table-wrap" tabindex="0" role="region" aria-label="Danh sách tài khoản; có thể cuộn ngang trên màn hình nhỏ">
          <table><thead><tr><th scope="col">EMAIL</th><th scope="col">KEY</th><th scope="col">MÃ OTP</th><th scope="col"><span class="sr-only">Thao tác</span></th><th scope="col" class="label-heading">LABEL</th></tr></thead><tbody></tbody></table>
        </div>
      </section>
      <dialog class="account-dialog" aria-labelledby="dialog-title">
        <div class="dialog-header"><div><div class="eyebrow">ACCOUNT / CONFIG</div><h2 id="dialog-title">Thêm tài khoản</h2></div><button class="icon-button close-dialog" type="button" aria-label="Đóng popup"><span aria-hidden="true">×</span></button></div>
        <form id="account-form" novalidate autocomplete="off">
          <div class="field"><label for="email">Email</label>
            <input id="email" name="email" type="email" placeholder="tester@example.com" required aria-describedby="dialog-error" autocapitalize="none" spellcheck="false" />
          </div>
          <div class="field"><label for="secret">Secret key</label>
            <input id="secret" name="secret" type="text" placeholder="Dán key 2FA vào đây" required aria-describedby="dialog-error" autocomplete="off" autocapitalize="none" spellcheck="false" />
          </div>
          <div class="field"><label for="project">Project <span class="optional">· tùy chọn</span></label>
            <input id="project" name="project" type="text" placeholder="Project A" aria-describedby="dialog-error" autocomplete="off" spellcheck="false" list="project-suggestions" />
            <datalist id="project-suggestions"></datalist>
          </div>
          <div class="field"><label for="label">Label <span class="optional">· tùy chọn</span></label>
            <input id="label" name="label" type="text" maxlength="48" placeholder="UAT · Ví chính" aria-describedby="dialog-error" />
          </div>
          <div class="form-actions"><button class="primary" type="submit">+ Thêm tài khoản</button><button class="cancel" type="button">Hủy</button></div>
          <p id="dialog-error" class="error" role="alert" hidden></p>
        </form>
      </dialog>
      <p id="form-error" class="error page-error" role="alert" hidden></p>
      <p id="status" class="status" role="status" aria-live="polite"></p>
      <footer><span>Bấm vào mã OTP để copy.</span><span>Dữ liệu riêng theo trình duyệt và domain.</span></footer>
      <dialog class="share-dialog" aria-labelledby="share-title">
        <div class="dialog-header"><div><div class="eyebrow">DATA / TRANSFER</div><h2 id="share-title">Chia sẻ dữ liệu</h2></div><button class="icon-button close-share" type="button" aria-label="Đóng popup chia sẻ"><span aria-hidden="true">×</span></button></div>
        <div class="share-body">
          <p class="share-warning">File và link chia sẻ chứa secret dạng plaintext. Chỉ gửi cho người tin cậy và không đăng công khai.</p>
          <section class="share-section" aria-labelledby="share-export-title">
            <h3 id="share-export-title">Xuất</h3>
            <div class="share-actions"><button id="download-export" class="secondary" type="button">Tải file JSON</button><button id="copy-export" class="secondary" type="button">Copy JSON</button><button id="copy-link" class="primary" type="button">Copy link chia sẻ</button></div>
          </section>
          <section class="share-section" aria-labelledby="share-import-title">
            <h3 id="share-import-title">Nhập</h3>
            <label for="import-text">Dán JSON hoặc link chia sẻ</label>
            <textarea id="import-text" rows="4" spellcheck="false" placeholder='{"app":"2fa-local","version":1,"accounts":[{"email":"...","secret":"..."}]}'></textarea>
            <div class="share-actions"><button id="apply-text" class="primary" type="button">Nhập từ nội dung</button></div>
            <label for="import-file">Hoặc chọn file JSON</label>
            <input id="import-file" type="file" accept="application/json,.json" />
          </section>
          <section id="link-preview" class="share-section share-preview" hidden aria-labelledby="link-preview-title">
            <h3 id="link-preview-title">Dữ liệu từ link</h3>
            <p id="link-preview-count"></p>
            <div class="share-actions"><button id="apply-link" class="primary" type="button">Nhập từ link</button><button id="dismiss-link" class="secondary" type="button">Bỏ qua</button></div>
          </section>
          <p id="share-message" class="share-message" role="status" aria-live="polite"></p>
        </div>
      </dialog>
    </main>`;

  function find<T extends Element>(selector: string): T {
    const element = root.querySelector<T>(selector);
    if (!element) throw new Error(`Thiếu thành phần giao diện: ${selector}`);
    return element;
  }

  const dialog = find<HTMLDialogElement>('dialog');
  const dialogTitle = find<HTMLElement>('#dialog-title');
  const addButton = find<HTMLButtonElement>('#add-account');
  const closeButton = find<HTMLButtonElement>('.close-dialog');
  const dialogError = find<HTMLParagraphElement>('#dialog-error');
  const form = find<HTMLFormElement>('form');
  const emailInput = find<HTMLInputElement>('#email');
  const secretInput = find<HTMLInputElement>('#secret');
  const labelInput = find<HTMLInputElement>('#label');
  const projectInput = find<HTMLInputElement>('#project');
  const projectSuggestions = find<HTMLDataListElement>('#project-suggestions');
  const timerElement = find<HTMLSpanElement>('.timer');
  const submitButton = find<HTMLButtonElement>('[type=submit]');
  const cancelButton = find<HTMLButtonElement>('.cancel');
  const errorElement = find<HTMLParagraphElement>('#form-error');
  const status = find<HTMLParagraphElement>('#status');
  const tbody = find<HTMLTableSectionElement>('tbody');
  const count = find<HTMLSpanElement>('#account-count');
  const remaining = find<HTMLSpanElement>('#remaining');
  const timerFill = find<HTMLSpanElement>('.timer-fill');
  const shareButton = find<HTMLButtonElement>('#open-share');
  const shareDialog = find<HTMLDialogElement>('.share-dialog');
  const closeShareButton = find<HTMLButtonElement>('.close-share');
  const downloadExportButton = find<HTMLButtonElement>('#download-export');
  const copyExportButton = find<HTMLButtonElement>('#copy-export');
  const copyLinkButton = find<HTMLButtonElement>('#copy-link');
  const applyTextButton = find<HTMLButtonElement>('#apply-text');
  const importText = find<HTMLTextAreaElement>('#import-text');
  const importFile = find<HTMLInputElement>('#import-file');
  const linkPreview = find<HTMLElement>('#link-preview');
  const linkPreviewCount = find<HTMLParagraphElement>('#link-preview-count');
  const applyLinkButton = find<HTMLButtonElement>('#apply-link');
  const dismissLinkButton = find<HTMLButtonElement>('#dismiss-link');
  const shareMessage = find<HTMLParagraphElement>('#share-message');

  let accounts: Account[] = [];
  let editingId: string | undefined;
  let opener: HTMLElement | undefined;
  let readOnlyError = '';
  let revision = 0;
  let activeCounter = -1;
  let alive = true;
  let copyRequest = 0;
  let shareOpener: HTMLElement | undefined;
  let pendingImport: AccountInput[] | null = null;
  let pendingMalformed = 0;
  const otpButtons = new Map<string, HTMLButtonElement>();
  const groupOpenState = new Map<string, boolean>();

  function showError(message: string) {
    const visibleMessage = message || readOnlyError;
    errorElement.textContent = visibleMessage;
    errorElement.hidden = !visibleMessage;
    dialogError.textContent = visibleMessage;
    dialogError.hidden = !visibleMessage;
    status.textContent = '';
    emailInput.removeAttribute('aria-invalid');
    secretInput.removeAttribute('aria-invalid');
    labelInput.removeAttribute('aria-invalid');
    projectInput.removeAttribute('aria-invalid');
  }

  function announce(message: string) {
    showError('');
    status.textContent = message;
  }

  function readStorage(): LoadResult {
    try {
      return loadAccounts(window.localStorage);
    } catch {
      return { ok: false, message: 'Không thể truy cập localStorage. Hãy cho phép website lưu dữ liệu.' };
    }
  }

  function resetForm() {
    if (dialog.open) dialog.close();
    if (alive && opener) {
      (opener.isConnected ? opener : addButton).focus();
      opener = undefined;
    }
    editingId = undefined;
    form.reset();
    highlightEditing();
    submitButton.textContent = '+ Thêm tài khoản';
    cancelButton.hidden = false;
    emailInput.removeAttribute('aria-invalid');
    secretInput.removeAttribute('aria-invalid');
    labelInput.removeAttribute('aria-invalid');
    projectInput.removeAttribute('aria-invalid');
  }

  function populateProjectSuggestions(source: readonly Account[]) {
    const options = groupAccounts(source)
      .filter((group) => group.name !== null)
      .map((group) => {
        const option = document.createElement('option');
        option.value = group.name as string;
        return option;
      });
    projectSuggestions.replaceChildren(...options);
  }

  function lockWrites(message: string) {
    readOnlyError = message;
    revision++;
    copyRequest++;
    resetForm();
    submitButton.disabled = true;
    addButton.disabled = true;
    renderAccounts();
    showError(message);
  }

  function sameAccounts(next: Account[]): boolean {
    return JSON.stringify(next) === JSON.stringify(accounts);
  }

  // Returns a current snapshot. A changed edit snapshot must be reviewed by the user first.
  function freshAccounts(): Account[] | null {
    if (readOnlyError) { showError(readOnlyError); return null; }
    const result = readStorage();
    if (!result.ok) { lockWrites(result.message); return null; }
    if (!sameAccounts(result.accounts)) {
      const wasEditing = editingId !== undefined;
      accounts = result.accounts;
      revision++;
      copyRequest++;
      if (wasEditing) resetForm();
      renderAccounts();
      if (wasEditing) {
        announce('Dữ liệu đã thay đổi ở tab khác. Đã hủy sửa; hãy chọn lại tài khoản.');
        return null;
      }
    }
    return result.accounts;
  }

  function commit(next: Account[], message: string, resetDraft = true): boolean {
    try {
      saveAccounts(window.localStorage, next);
    } catch (error) {
      showError(error instanceof Error ? error.message : 'Không thể lưu tài khoản.');
      return false;
    }
    accounts = next;
    revision++;
    copyRequest++;
    if (resetDraft) resetForm();
    renderAccounts();
    announce(message);
    return true;
  }

  function onSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (!dialog.open) return;
    const fresh = freshAccounts();
    if (!fresh) return;
    try {
      const input = { email: emailInput.value, secret: secretInput.value, label: labelInput.value, project: projectInput.value };
      const wasEditing = editingId !== undefined;
      const next = wasEditing
        ? updateAccount(fresh, editingId!, input)
        : addAccount(fresh, input, crypto.randomUUID());
      const saved = wasEditing ? next.find((item) => item.id === editingId) : next[next.length - 1];
      if (saved) groupOpenState.set(projectGroupKey(saved.project), true);
      commit(next, wasEditing ? 'Đã lưu thay đổi.' : 'Đã thêm tài khoản.');
    } catch (error) {
      showError(error instanceof Error ? error.message : 'Không thể lưu tài khoản.');
      if (error instanceof AccountValidationError) {
        const field = error.field === 'email' ? emailInput
          : error.field === 'label' ? labelInput
          : error.field === 'project' ? projectInput : secretInput;
        field.setAttribute('aria-invalid', 'true');
        field.focus();
      }
    }
  }

  function beginEdit(id: string) {
    const fresh = freshAccounts();
    if (!fresh) return;
    const account = fresh.find((item) => item.id === id);
    if (!account) { showError('Tài khoản không còn tồn tại.'); return; }
    opener = [...tbody.querySelectorAll<HTMLElement>('[data-action=edit]')].find((element) => element.closest<HTMLTableRowElement>('tr')?.dataset.accountId === id) ?? addButton;
    editingId = id;
    emailInput.value = account.email;
    secretInput.value = account.secret;
    labelInput.value = account.label ?? '';
    projectInput.value = account.project ?? '';
    populateProjectSuggestions(fresh);
    highlightEditing();
    submitButton.textContent = 'Lưu thay đổi';
    cancelButton.hidden = false;
    showError('');
    dialogTitle.textContent = 'Cập nhật tài khoản';
    if (!dialog.open) dialog.showModal();
    emailInput.focus();
  }

  function deleteAccount(id: string) {
    const fresh = freshAccounts();
    if (!fresh) return;
    const account = fresh.find((item) => item.id === id);
    if (!account) { showError('Tài khoản không còn tồn tại.'); return; }
    if (!window.confirm(`Xóa tài khoản ${account.email}?`)) return;
    // confirm may block while another tab changes storage; read once more before writing.
    const latest = freshAccounts();
    if (!latest) return;
    const current = latest.find((item) => item.id === id);
    if (!current || current.email !== account.email || current.secret !== account.secret
      || current.label !== account.label || current.project !== account.project) {
      showError('Tài khoản đã thay đổi ở tab khác. Hãy kiểm tra lại trước khi xóa.');
      return;
    }
    try { commit(removeAccount(latest, id), 'Đã xóa tài khoản.', editingId === id); }
    catch (error) { showError(error instanceof Error ? error.message : 'Không thể xóa tài khoản.'); }
  }

  function isCurrent(account: Account, expectedRevision: number): boolean {
    return alive && revision === expectedRevision
      && accounts.some((item) => item.id === account.id && item.secret === account.secret);
  }

  async function fillOtp(account: Account, button: HTMLButtonElement, counter: number, expectedRevision: number) {
    try {
      const code = await generateTotp(account.secret, counter * 30_000);
      if (!isCurrent(account, expectedRevision) || otpButtons.get(account.id) !== button) return;
      if (getTimeStep(Date.now()).counter !== counter) { refreshClock(); return; }
      button.textContent = formatOtp(code);
      button.disabled = false;
      button.classList.remove('otp-error');
      button.title = 'Bấm để copy mã OTP';
    } catch (error) {
      if (!isCurrent(account, expectedRevision) || otpButtons.get(account.id) !== button) return;
      if (getTimeStep(Date.now()).counter !== counter) { refreshClock(); return; }
      button.textContent = 'Lỗi tạo mã';
      button.classList.add('otp-error');
      button.title = error instanceof Error ? error.message : 'Không thể tạo OTP.';
      button.disabled = true;
    }
  }

  async function copyOtp(account: Account) {
    const expectedRevision = revision;
    const request = ++copyRequest;
    showError('');
    clearCopyFeedback();
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard không được hỗ trợ.');
      // Retry once if the time step changes while Web Crypto is working.
      for (let attempt = 0; attempt < 2; attempt++) {
        const now = Date.now();
        const { counter } = getTimeStep(now);
        const code = await generateTotp(account.secret, now);
        if (!isCurrent(account, expectedRevision) || request !== copyRequest) return;
        if (getTimeStep(Date.now()).counter !== counter) { refreshClock(); continue; }
        await navigator.clipboard.writeText(code);
        if (isCurrent(account, expectedRevision) && request === copyRequest) {
          if (getTimeStep(Date.now()).counter !== counter) {
            refreshClock();
            showError('Mã vừa copy đã hết hạn. Hãy bấm lại để lấy mã mới.');
          } else {
            showCopyFeedback(account.id);
            announce(`Đã copy mã OTP của ${account.email}.`);
          }
        }
        return;
      }
      throw new Error('Thời gian hệ thống thay đổi trong khi tạo mã.');
    } catch {
      if (isCurrent(account, expectedRevision) && request === copyRequest) {
        showError('Không thể copy mã OTP. Hãy kiểm tra quyền clipboard, mở trang qua HTTPS và thử lại.');
      }
    }
  }

  let copyFeedbackTimer: number | undefined;
  let copiedButton: HTMLButtonElement | undefined;

  function clearCopyFeedback() {
    window.clearTimeout(copyFeedbackTimer);
    copyFeedbackTimer = undefined;
    copiedButton?.classList.remove('is-copied');
    copiedButton = undefined;
  }

  function showCopyFeedback(id: string) {
    clearCopyFeedback();
    copiedButton = otpButtons.get(id);
    copiedButton?.classList.add('is-copied');
    copyFeedbackTimer = window.setTimeout(clearCopyFeedback, 1400);
  }

  function highlightEditing() {
    form.classList.toggle('is-editing', editingId !== undefined);
    for (const row of tbody.querySelectorAll<HTMLTableRowElement>('tr[data-account-id]')) {
      row.classList.toggle('is-editing', row.dataset.accountId === editingId);
    }
  }

  function renderAccounts() {
    const focusedAction = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusedId = focusedAction?.closest<HTMLTableRowElement>('tr[data-account-id]')?.dataset.accountId;
    const actionName = focusedAction?.dataset.action;
    clearCopyFeedback();
    otpButtons.clear();
    tbody.replaceChildren();
    count.textContent = String(accounts.length);
    if (!accounts.length) {
      const cell = document.createElement('td');
      cell.colSpan = 5;
      cell.className = 'empty';
      cell.textContent = readOnlyError ? 'Không thể tải danh sách tài khoản.' : 'Chưa có tài khoản. Bấm Thêm tài khoản để bắt đầu.';
      const row = document.createElement('tr');
      row.append(cell);
      tbody.append(row);
    }
    const groups = groupAccounts(accounts);
    const groupKeys = new Set(groups.map((group) => group.key));
    for (const key of [...groupOpenState.keys()]) {
      if (!groupKeys.has(key)) groupOpenState.delete(key);
    }
    groups.forEach((group, groupIndex) => {
      const open = groupOpenState.get(group.key) ?? groupIndex === 0;
      const headerRow = document.createElement('tr');
      headerRow.className = 'project-group-row';
      const headerCell = document.createElement('td');
      headerCell.colSpan = 5;
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'group-toggle';
      toggle.dataset.groupKey = group.key;
      toggle.setAttribute('aria-expanded', String(open));
      toggle.textContent = `${group.name ?? 'Chưa phân loại'} · ${group.accounts.length} tài khoản`;
      toggle.addEventListener('click', () => {
        const nextOpen = !(groupOpenState.get(group.key) ?? groupIndex === 0);
        groupOpenState.set(group.key, nextOpen);
        toggle.setAttribute('aria-expanded', String(nextOpen));
        for (const rowElement of tbody.querySelectorAll<HTMLTableRowElement>('tr[data-group-key]')) {
          if (rowElement.dataset.groupKey === group.key) rowElement.hidden = !nextOpen;
        }
      });
      headerCell.append(toggle);
      headerRow.append(headerCell);
      tbody.append(headerRow);
      for (const account of group.accounts) {
      const row = document.createElement('tr');
      row.dataset.accountId = account.id;
      row.dataset.groupKey = group.key;
      row.hidden = !open;
      const email = document.createElement('td');
      email.textContent = account.email;
      const secret = document.createElement('td');
      secret.className = 'secret';
      secret.textContent = account.secret;
      const otpCell = document.createElement('td');
      const otpButton = document.createElement('button');
      otpButton.type = 'button';
      otpButton.className = 'otp';
      otpButton.disabled = true;
      otpButton.textContent = 'Đang tạo…';
      otpButton.setAttribute('aria-label', `Copy mã OTP của ${account.email}`);
      otpButton.addEventListener('click', () => { void copyOtp(account); });
      otpButtons.set(account.id, otpButton);
      otpCell.append(otpButton);
      const actionCell = document.createElement('td');
      const actions = document.createElement('div');
      actions.className = 'row-actions';
      for (const [label, action] of [
        ['Sửa', () => beginEdit(account.id)], ['Xóa', () => deleteAccount(account.id)],
      ] as const) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `icon-button${label === 'Xóa' ? ' danger' : ''}`;
        button.dataset.action = label === 'Sửa' ? 'edit' : 'delete';
        // Only constant SVG paths are inserted here; account values stay in text/attributes.
        button.innerHTML = label === 'Sửa'
          ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 3 5 5-12 12-6 1 1-6Z"/><path d="m14 5 5 5"/></svg>'
          : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg>';
        button.setAttribute('aria-label', `${label} tài khoản ${account.email}`);
        button.disabled = Boolean(readOnlyError);
        button.addEventListener('click', action);
        actions.append(button);
      }
      actionCell.append(actions);
      const labelCell = document.createElement('td');
      labelCell.className = 'label-cell';
      if (account.label) {
        const badge = document.createElement('span');
        badge.className = 'account-label';
        badge.textContent = account.label;
        labelCell.append(badge);
      }
      row.append(email, secret, otpCell, actionCell, labelCell);
      tbody.append(row);
      }
    });
    if (!dialog.open && focusedId && actionName) {
      const replacement = [...tbody.querySelectorAll<HTMLElement>('[data-action]')].find((element) => {
        const rowElement = element.closest<HTMLTableRowElement>('tr');
        return element.dataset.action === actionName
          && rowElement?.dataset.accountId === focusedId && !rowElement.hidden;
      });
      (replacement ?? addButton).focus();
    }
    highlightEditing();
    updateShareAvailability();
    activeCounter = -1;
    refreshClock();
  }

  function refreshClock() {
    if (!alive) return;
    const { counter, remainingSeconds } = getTimeStep(Date.now());
    const text = String(remainingSeconds);
    if (remaining.textContent !== text) remaining.textContent = text;
    timerElement.classList.toggle('is-urgent', remainingSeconds <= 5);
    timerFill.style.width = `${remainingSeconds / 30 * 100}%`;
    if (activeCounter === counter) return;
    activeCounter = counter;
    clearCopyFeedback();
    for (const account of accounts) {
      const button = otpButtons.get(account.id);
      if (!button) continue;
      button.disabled = true;
      button.textContent = 'Đang tạo…';
      void fillOtp(account, button, counter, revision);
    }
  }

  function beginAdd() {
    const fresh = freshAccounts();
    if (!fresh) return;
    resetForm();
    populateProjectSuggestions(fresh);
    opener = addButton;
    dialogTitle.textContent = 'Thêm tài khoản';
    showError('');
    dialog.showModal();
    emailInput.focus();
  }

  function onCancel() { resetForm(); announce('Đã hủy thao tác.'); }
  function onDialogCancel(event: Event) { event.preventDefault(); onCancel(); }

  function onStorage(event: StorageEvent) {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    try { if (event.storageArea && event.storageArea !== window.localStorage) return; }
    catch { lockWrites('Không thể truy cập localStorage.'); return; }
    const result = readStorage();
    if (!result.ok) { lockWrites(result.message); return; }
    accounts = result.accounts;
    readOnlyError = '';
    submitButton.disabled = false;
    addButton.disabled = false;
    revision++;
    copyRequest++;
    resetForm();
    renderAccounts();
    if (pendingImport) previewLinkImport(pendingImport, pendingMalformed);
    announce('Dữ liệu đã cập nhật từ tab khác. Mọi thay đổi đang sửa đã được hủy.');
  }

  function setShareMessage(message: string, isError = false) {
    shareMessage.textContent = message;
    shareMessage.classList.toggle('is-error', isError);
  }

  function updateShareAvailability() {
    const blocked = Boolean(readOnlyError);
    for (const exportButton of [downloadExportButton, copyExportButton, copyLinkButton]) {
      exportButton.disabled = blocked || accounts.length === 0;
    }
    applyTextButton.disabled = blocked;
    importFile.disabled = blocked;
    applyLinkButton.disabled = blocked || pendingImport === null;
  }

  function openShareDialog(trigger: HTMLElement) {
    if (dialog.open) resetForm();
    shareOpener = trigger;
    updateShareAvailability();
    if (!shareDialog.open) shareDialog.showModal();
  }

  function hideLinkPreview() {
    pendingImport = null;
    pendingMalformed = 0;
    linkPreview.hidden = true;
    linkPreviewCount.textContent = '';
    updateShareAvailability();
  }

  function closeShareDialog() {
    if (shareDialog.open) shareDialog.close();
    importText.value = '';
    setShareMessage('');
    hideLinkPreview();
    const target = shareOpener;
    shareOpener = undefined;
    if (alive && target) (target.isConnected ? target : shareButton).focus();
  }

  function beginShare() {
    openShareDialog(shareButton);
    importText.value = '';
    setShareMessage('');
    hideLinkPreview();
  }

  async function writeClipboard(text: string): Promise<boolean> {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard không được hỗ trợ.');
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  async function onCopyExport() {
    const ok = await writeClipboard(serializeExport(accounts));
    if (!alive) return;
    if (ok) setShareMessage('Đã copy JSON. Nội dung chứa secret, hãy giữ cẩn thận.');
    else setShareMessage('Không thể copy JSON. Hãy kiểm tra quyền clipboard, mở trang qua HTTPS và thử lại.', true);
  }

  async function onCopyShareLink() {
    const result = await encodeShareLink(buildShareBaseUrl(window.location), accounts);
    if (!alive) return;
    if (!result.ok) { setShareMessage(result.message, true); return; }
    const copied = await writeClipboard(result.url);
    if (!alive) return;
    if (!copied) {
      setShareMessage('Không thể copy link chia sẻ. Hãy kiểm tra quyền clipboard và thử lại.', true);
      return;
    }
    setShareMessage(result.warning
      ? `Đã copy link (${result.url.length} ký tự). ${result.warning}`
      : `Đã copy link chia sẻ (${result.url.length} ký tự).`);
  }

  function revokeObjectUrl(url: string) {
    if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
  }

  function onDownloadExport() {
    let url: string | undefined;
    try {
      const blob = new Blob([serializeExport(accounts)], { type: 'application/json' });
      url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `2fa-local-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.rel = 'noopener';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setShareMessage('Đã tải file JSON. File chứa secret, hãy giữ cẩn thận.');
      const pendingUrl = url;
      window.setTimeout(() => revokeObjectUrl(pendingUrl), 0);
    } catch {
      if (url) revokeObjectUrl(url);
      setShareMessage('Không thể tạo file trên trình duyệt này. Hãy dùng Copy JSON.', true);
    }
  }

  function importEntries(entries: readonly AccountInput[], malformed: number): boolean {
    const fresh = freshAccounts();
    if (!fresh) {
      setShareMessage(readOnlyError || 'Dữ liệu vừa thay đổi ở tab khác. Hãy bấm Nhập lại.', true);
      updateShareAvailability();
      return false;
    }
    const result = mergeAccounts(fresh, entries);
    if (!result.ok) { setShareMessage(result.message, true); return false; }
    const { added, duplicates, invalid } = result.value;
    const invalidTotal = invalid + malformed;
    if (added > 0 && !commit(result.value.accounts, `Đã nhập ${added} tài khoản.`, false)) {
      setShareMessage('Không thể lưu dữ liệu nhập. Hãy kiểm tra quyền lưu và dung lượng trình duyệt.', true);
      return false;
    }
    const parts = [];
    if (added > 0) parts.push(`thêm ${added}`);
    parts.push(`bỏ qua ${duplicates} trùng`);
    if (invalidTotal > 0) parts.push(`${invalidTotal} dòng lỗi`);
    setShareMessage(added > 0 ? `Đã nhập: ${parts.join(' · ')}.` : `Không có tài khoản mới: ${parts.join(' · ')}.`);
    hideLinkPreview();
    updateShareAvailability();
    return true;
  }

  function applyImportResult(result: Result<ParsedImport>) {
    if (!result.ok) { setShareMessage(result.message, true); return; }
    importEntries(result.value.entries, result.value.malformed);
  }

  function shareHashFrom(text: string): string | null {
    if (text.startsWith(`#${SHARE_PARAM}=`) || text.startsWith(`${SHARE_PARAM}=`)) return text;
    if (!/^https?:\/\//i.test(text)) return null;
    const index = text.indexOf(`#${SHARE_PARAM}=`);
    return index >= 0 ? text.slice(index) : null;
  }

  async function importFromText(raw: string) {
    const text = raw.trim();
    if (!text) { setShareMessage('Hãy dán JSON hoặc link chia sẻ trước.', true); return; }
    const hash = shareHashFrom(text);
    if (hash) {
      const result = await decodeShareLink(hash);
      if (!alive) return;
      applyImportResult(result);
      return;
    }
    applyImportResult(parseImportText(text));
  }

  function readFileText(file: File): Promise<string> {
    if (typeof file.text === 'function') return file.text();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Không đọc được file đã chọn.'));
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.readAsText(file);
    });
  }

  async function onFileChange() {
    const file = importFile.files?.[0];
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      importFile.value = '';
      setShareMessage('File quá lớn (tối đa 256 KB).', true);
      return;
    }
    try {
      await importFromText(await readFileText(file));
    } catch (error) {
      if (alive) setShareMessage(error instanceof Error ? error.message : 'Không đọc được file đã chọn.', true);
    } finally {
      importFile.value = '';
    }
  }

  function previewLinkImport(entries: readonly AccountInput[], malformed: number) {
    pendingImport = [...entries];
    pendingMalformed = malformed;
    let counter = 0;
    const result = mergeAccounts(accounts, entries, () => `preview-${++counter}`);
    if (!result.ok) {
      linkPreviewCount.textContent = result.message;
    } else {
      const { added, duplicates, invalid } = result.value;
      const parts = [`thêm ${added}`, `bỏ qua ${duplicates} trùng`];
      const invalidTotal = invalid + malformed;
      if (invalidTotal > 0) parts.push(`${invalidTotal} dòng lỗi`);
      linkPreviewCount.textContent = `Link chứa ${entries.length + malformed} tài khoản · ${parts.join(' · ')}.`;
    }
    linkPreview.hidden = false;
    updateShareAvailability();
  }

  function clearShareHash() {
    if (!window.location.hash) return;
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    } catch { /* history có thể bị chặn; dữ liệu đã được đọc vào bộ nhớ. */ }
  }

  async function checkShareHash() {
    const hash = window.location.hash;
    if (!hash.startsWith(`#${SHARE_PARAM}=`)) return;
    // Strip the secret from the address bar immediately; the payload stays in memory.
    clearShareHash();
    const result = await decodeShareLink(hash);
    if (!alive) return;
    openShareDialog(shareButton);
    if (!result.ok) { setShareMessage(result.message, true); return; }
    previewLinkImport(result.value.entries, result.value.malformed);
    setShareMessage('Kiểm tra số lượng rồi chọn Nhập từ link để thêm vào trình duyệt này.');
    applyLinkButton.focus();
  }

  function onApplyLink() {
    if (!pendingImport) { setShareMessage('Không còn dữ liệu từ link để nhập.', true); return; }
    importEntries(pendingImport, pendingMalformed);
  }

  function onDismissLink() {
    hideLinkPreview();
    setShareMessage('Đã bỏ qua dữ liệu từ link.');
  }

  function onShareCancel(event: Event) {
    event.preventDefault();
    closeShareDialog();
  }

  function onHashChange() {
    void checkShareHash();
  }

  function onCopyExportClick() {
    void onCopyExport();
  }

  function onCopyShareLinkClick() {
    void onCopyShareLink();
  }

  function onApplyText() {
    void importFromText(importText.value);
  }

  function onFileInputChange() {
    void onFileChange();
  }

  const initial = readStorage();
  if (initial.ok) { accounts = initial.accounts; renderAccounts(); }
  else lockWrites(initial.message);
  addButton.addEventListener('click', beginAdd);
  closeButton.addEventListener('click', onCancel);
  dialog.addEventListener('cancel', onDialogCancel);
  form.addEventListener('submit', onSubmit);
  cancelButton.addEventListener('click', onCancel);
  window.addEventListener('storage', onStorage);
  window.addEventListener('focus', refreshClock);
  document.addEventListener('visibilitychange', refreshClock);
  shareButton.addEventListener('click', beginShare);
  closeShareButton.addEventListener('click', closeShareDialog);
  shareDialog.addEventListener('cancel', onShareCancel);
  downloadExportButton.addEventListener('click', onDownloadExport);
  copyExportButton.addEventListener('click', onCopyExportClick);
  copyLinkButton.addEventListener('click', onCopyShareLinkClick);
  applyTextButton.addEventListener('click', onApplyText);
  importFile.addEventListener('change', onFileInputChange);
  applyLinkButton.addEventListener('click', onApplyLink);
  dismissLinkButton.addEventListener('click', onDismissLink);
  window.addEventListener('hashchange', onHashChange);
  const timer = window.setInterval(refreshClock, 250);
  void checkShareHash();

  return () => {
    alive = false;
    revision++;
    copyRequest++;
    window.clearInterval(timer);
    clearCopyFeedback();
    if (dialog.open) dialog.close();
    if (shareDialog.open) shareDialog.close();
    addButton.removeEventListener('click', beginAdd);
    closeButton.removeEventListener('click', onCancel);
    dialog.removeEventListener('cancel', onDialogCancel);
    form.removeEventListener('submit', onSubmit);
    cancelButton.removeEventListener('click', onCancel);
    shareButton.removeEventListener('click', beginShare);
    closeShareButton.removeEventListener('click', closeShareDialog);
    shareDialog.removeEventListener('cancel', onShareCancel);
    downloadExportButton.removeEventListener('click', onDownloadExport);
    copyExportButton.removeEventListener('click', onCopyExportClick);
    copyLinkButton.removeEventListener('click', onCopyShareLinkClick);
    applyTextButton.removeEventListener('click', onApplyText);
    importFile.removeEventListener('change', onFileInputChange);
    applyLinkButton.removeEventListener('click', onApplyLink);
    dismissLinkButton.removeEventListener('click', onDismissLink);
    window.removeEventListener('hashchange', onHashChange);
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('focus', refreshClock);
    document.removeEventListener('visibilitychange', refreshClock);
  };
}
