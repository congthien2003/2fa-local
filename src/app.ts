import {
  AccountValidationError, LABEL_COLORS, STORAGE_KEY, normalizeLabelColor, addAccount, loadAccounts,
  removeAccount, saveAccounts, updateAccount,
} from './accounts';
import type { Account, AccountInput, LoadResult } from './accounts';
import {
  addProject, clearProject, projectGroupKey, projectGroups, renameProject,
} from './groups';
import type { AccountGroup } from './groups';
import {
  PROJECTS_STORAGE_KEY, loadProjectNames, mergeProjectNames, saveProjectNames,
} from './projects';
import {
  MAX_IMPORT_BYTES, SHARE_PARAM, buildShareBaseUrl, decodeShareLink, encodeShareLink,
  mergeAccounts, parseImportText, serializeExport,
} from './share';
import type { ParsedImport, Result } from './share';
import { formatOtp, generateTotp, getTimeStep } from './totp';

// Static SVG path data only; project names are always assigned through textContent.
const PROJECT_ACTION_PATHS = {
  rename: ['M12 20h9', 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z'],
  delete: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6', 'M10 11v6M14 11v6'],
} as const;

const ACCOUNT_ACTION_PATHS = {
  edit: ['m16 3 5 5-12 12-6 1 1-6Z', 'm14 5 5 5'],
  delete: ['M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7'],
} as const;

function createSvgIcon(paths: readonly string[], strokeWidth = '1.8'): SVGSVGElement {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', strokeWidth);
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const data of paths) {
    const path = document.createElementNS(namespace, 'path');
    path.setAttribute('d', data);
    svg.append(path);
  }
  return svg;
}

export function mountApp(root: HTMLElement): () => void {
  // This template is constant. Account values are assigned with textContent/value only.
  const markup = `
    <main>
      <div class="eyebrow">LOCAL / AUTHENTICATOR</div>
      <header class="page-header">
        <div><h1>2FA Local<span class="accent">.</span></h1><p>Các tài khoản test, ở cùng một chỗ.</p></div>
        <span class="badge"><span class="dot"></span>Lưu trên trình duyệt</span>
      </header>
      <div class="app-layout">
      <aside id="projects" class="project-sidebar" aria-label="Danh sách project">
        <div class="sidebar-header">
          <button id="collapse-projects" class="icon-button" type="button" aria-controls="projects" aria-label="Thu gọn project" title="Thu gọn project"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 6l-6 6 6 6"/></svg></button>
          <span class="eyebrow">PROJECTS</span>
          <button id="manage-projects" class="secondary" type="button">Quản lý project</button>
        </div>
        <nav id="project-nav" class="project-nav" aria-label="Chọn project"></nav>
      </aside>
      <section class="panel" aria-label="Quản lý tài khoản 2FA">
        <div class="list-header">
          <div class="list-title">
            <button id="expand-projects" class="icon-button" type="button" aria-controls="projects" aria-label="Mở danh sách project" title="Mở danh sách project" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h18v14H3zM9 5v14"/></svg></button>
            <span class="eyebrow">ACCOUNTS</span>
            <span id="active-project" hidden></span>
          </div>
          <div class="list-actions">
            <button id="compact" class="icon-button" type="button" aria-label="Chế độ thu gọn dòng" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M4 10h16M4 14h16M4 18h16"/></svg></button>
            <button id="open-share" class="secondary" type="button">Chia sẻ</button>
            <button id="add-account" class="primary" type="button">+ Thêm tài khoản</button>
          </div>
        </div>
        <div class="toolbar">
          <span class="count">Tài khoản <span class="count-value">/ <span id="account-count">0</span></span></span>
          <span class="timer" role="timer">
            <span class="sr-only">Đổi mã sau </span><span id="remaining">30</span><span class="sr-only"> giây</span>
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <circle cx="16" cy="16" r="14" class="timer-track"/>
              <circle cx="16" cy="16" r="14" pathLength="100" class="timer-fill"/>
            </svg>
          </span>
        </div>
        <div class="table-wrap" tabindex="0" role="region" aria-label="Danh sách tài khoản; có thể cuộn ngang trên màn hình nhỏ">
          <table><colgroup><col class="col-email"><col class="col-key"><col class="col-otp"><col class="col-actions"><col class="col-label"></colgroup><thead><tr><th scope="col">EMAIL</th><th scope="col">KEY</th><th scope="col" class="otp-heading">MÃ OTP</th><th scope="col"><span class="sr-only">Thao tác</span></th><th scope="col" class="label-heading">LABEL</th></tr></thead><tbody></tbody></table>
        </div>
      </section>
      </div>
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
            <div class="label-colors" role="radiogroup" aria-label="Màu label">
              ${Object.entries(LABEL_COLORS).map(([color, name]) => `
                <input type="radio" name="labelColor" value="${color}" data-color="${color}" aria-label="${name}" title="${name}" ${color === 'green' ? 'checked' : ''} />
              `).join('')}
            </div>
          </div>
          <div class="form-actions"><button class="primary" type="submit">+ Thêm tài khoản</button><button class="cancel" type="button">Hủy</button></div>
          <p id="dialog-error" class="error" role="alert" hidden></p>
        </form>
      </dialog>
      <p id="form-error" class="error page-error" role="alert" hidden></p>
      <p id="status" class="status" role="status" aria-live="polite"></p>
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
      <dialog class="project-dialog" aria-labelledby="projects-title">
        <div class="dialog-header">
          <div>
            <div class="eyebrow">PROJECTS / MANAGE</div>
            <h2 id="projects-title">Quản lý project</h2>
            <p class="dialog-subtitle">Tạo, đổi tên hoặc xoá project. Tài khoản không bị xoá theo.</p>
          </div>
          <button class="icon-button close-projects" type="button" aria-label="Đóng quản lý project"><span aria-hidden="true">×</span></button>
        </div>
        <div class="project-manage-body">
          <form id="create-project-form" class="create-project-form" novalidate>
            <div class="project-form-head">
              <label for="new-project-name">Project mới</label>
              <span class="project-form-hint">Tối đa 48 ký tự</span>
            </div>
            <div class="create-project-row">
              <input id="new-project-name" name="new-project-name" type="text" maxlength="48" placeholder="VD: Project Alpha" autocomplete="off" spellcheck="false" />
              <button class="primary" type="submit">Thêm project</button>
            </div>
          </form>
          <div class="project-feedback">
            <p id="project-message" class="share-message" role="status" aria-live="polite" hidden></p>
            <p id="project-error" class="error" role="alert" hidden></p>
          </div>
          <section class="project-list-section" aria-labelledby="project-list-title">
            <div class="project-list-head">
              <h3 id="project-list-title">Danh sách project</h3>
              <span id="project-total" class="project-total"></span>
            </div>
            <div id="project-list" class="project-list"></div>
          </section>
        </div>
      </dialog>
    </main>`;
  const parsed = new DOMParser().parseFromString(markup, 'text/html');
  root.replaceChildren(...Array.from(parsed.body.childNodes));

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
  const timerFill = find<SVGCircleElement>('.timer-fill');
  const layout = find<HTMLElement>('.app-layout');
  const sidebar = find<HTMLElement>('#projects');
  const collapse = find<HTMLButtonElement>('#collapse-projects');
  const expand = find<HTMLButtonElement>('#expand-projects');
  const activeProject = find<HTMLElement>('#active-project');
  const compact = find<HTMLButtonElement>('#compact');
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
  const projectNav = find<HTMLElement>('#project-nav');
  const manageProjectsButton = find<HTMLButtonElement>('#manage-projects');
  const projectDialog = find<HTMLDialogElement>('.project-dialog');
  const closeProjectsButton = find<HTMLButtonElement>('.close-projects');
  const createProjectForm = find<HTMLFormElement>('#create-project-form');
  const newProjectNameInput = find<HTMLInputElement>('#new-project-name');
  const createProjectButton = find<HTMLButtonElement>('#create-project-form [type=submit]');
  const projectList = find<HTMLElement>('#project-list');
  const projectTotal = find<HTMLElement>('#project-total');
  const projectMessage = find<HTMLParagraphElement>('#project-message');
  const projectError = find<HTMLParagraphElement>('#project-error');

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
  let pendingProjectNames: string[] = [];
  let projectNames: string[] = [];
  let selectedProjectKey: string | null = null;
  let editingProjectKey: string | null = null;
  let projectOpener: HTMLElement | undefined;
  const otpButtons = new Map<string, HTMLButtonElement>();

  function setPreference(key: 'collapsed' | 'compact', enabled?: boolean) {
    const storageKey = `2fa-local.ui.${key}`;
    let active = enabled;
    try {
      if (active === undefined) active = localStorage.getItem(storageKey) === 'true';
      else localStorage.setItem(storageKey, String(active));
    } catch { /* Keep the current view usable without persistent storage. */ }
    layout.classList.toggle(`is-${key}`, Boolean(active));
    if (key === 'collapsed') {
      sidebar.hidden = Boolean(active);
      expand.hidden = !active;
      activeProject.hidden = !active;
    } else {
      compact.setAttribute('aria-pressed', String(Boolean(active)));
      compact.title = active ? 'Chiều cao dòng mặc định' : 'Thu gọn dòng';
    }
  }

  function toggleSidebar() {
    setPreference('collapsed', !sidebar.hidden);
    (sidebar.hidden ? expand : collapse).focus();
  }

  function toggleCompact() {
    setPreference('compact', !layout.classList.contains('is-compact'));
  }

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

  function populateProjectSuggestions(source: readonly Account[], registeredNames: readonly string[]) {
    const options = projectGroups(source, registeredNames)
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
      const input = {
        email: emailInput.value, secret: secretInput.value, label: labelInput.value,
        labelColor: normalizeLabelColor(new FormData(form).get('labelColor')), project: projectInput.value,
      };
      const wasEditing = editingId !== undefined;
      const next = wasEditing
        ? updateAccount(fresh, editingId!, input)
        : addAccount(fresh, input, crypto.randomUUID());
      const saved = wasEditing ? next.find((item) => item.id === editingId) : next[next.length - 1];
      if (saved) selectedProjectKey = projectGroupKey(saved.project);
      commit(next, wasEditing ? 'Đã lưu thay đổi.' : 'Đã thêm tài khoản.');
    } catch (error) {
      showError(error instanceof Error ? error.message : 'Không thể lưu tài khoản.');
      if (error instanceof AccountValidationError) {
        let field = emailInput;
        if (error.field === 'secret') field = secretInput;
        else if (error.field === 'label') field = labelInput;
        else if (error.field === 'project') field = projectInput;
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
    find<HTMLInputElement>(`input[name="labelColor"][value="${account.labelColor ?? 'green'}"]`).checked = true;
    projectInput.value = account.project ?? '';
    populateProjectSuggestions(fresh, loadProjectNames(window.localStorage));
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
      || current.label !== account.label || current.labelColor !== account.labelColor || current.project !== account.project) {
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
          if (getTimeStep(Date.now()).counter === counter) {
            showCopyFeedback(account.id);
            announce(`Đã copy mã OTP của ${account.email}.`);
          } else {
            refreshClock();
            showError('Mã vừa copy đã hết hạn. Hãy bấm lại để lấy mã mới.');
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

  function renderSidebar(groups: readonly AccountGroup[]) {
    const buttons: HTMLButtonElement[] = [];
    const makeButton = (label: string, count: number, key: string | null) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'project-nav-item';
      button.dataset.navKind = key === null ? 'all' : 'project';
      if (key !== null) button.dataset.groupKey = key;
      if (key === null) {
        button.textContent = `${count} tài khoản`;
        button.setAttribute('aria-label', `${label} · ${count} tài khoản`);
      } else {
        const nameElement = document.createElement('span');
        nameElement.className = 'project-nav-name';
        nameElement.textContent = label;
        const badge = document.createElement('span');
        badge.className = `project-count-badge${count === 0 ? ' is-zero' : ''}`;
        badge.textContent = String(count);
        button.append(nameElement, badge);
        button.setAttribute('aria-label', `${label} · ${count} tài khoản`);
      }
      if (selectedProjectKey === key) {
        button.setAttribute('aria-current', 'true');
        activeProject.textContent = label;
        activeProject.title = label;
      }
      button.addEventListener('click', () => {
        selectedProjectKey = key;
        renderAccounts();
      });
      buttons.push(button);
    };
    makeButton('Tất cả tài khoản', accounts.length, null);
    for (const group of groups) {
      makeButton(group.name ?? 'Chưa phân loại', group.accounts.length, group.key);
    }
    projectNav.replaceChildren(...buttons);
  }

  function renderAccounts() {
    const focusedAction = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusedId = focusedAction?.closest<HTMLTableRowElement>('tr[data-account-id]')?.dataset.accountId;
    const actionName = focusedAction?.dataset.action;
    const focusedNav = focusedAction?.classList.contains('project-nav-item')
      ? { kind: focusedAction.dataset.navKind ?? '', key: focusedAction.dataset.groupKey ?? '' }
      : null;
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
    const groups = projectGroups(accounts, projectNames);
    if (selectedProjectKey !== null && !groups.some((group) => group.key === selectedProjectKey)) {
      selectedProjectKey = null;
    }
    renderSidebar(groups);
    const visible = selectedProjectKey === null
      ? accounts
      : groups.find((group) => group.key === selectedProjectKey)?.accounts ?? [];
    if (accounts.length && !visible.length) {
      const cell = document.createElement('td');
      cell.colSpan = 5;
      cell.className = 'empty';
      cell.textContent = 'Chưa có tài khoản trong project này. Bấm Thêm tài khoản để bắt đầu.';
      const row = document.createElement('tr');
      row.append(cell);
      tbody.append(row);
    }
    for (const account of visible) {
      const row = document.createElement('tr');
      row.dataset.accountId = account.id;
      const email = document.createElement('td');
      email.className = 'account-email';
      email.textContent = account.email;
      const secret = document.createElement('td');
      secret.className = 'secret';
      secret.textContent = account.secret;
      const otpCell = document.createElement('td');
      otpCell.className = 'otp-cell';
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
        const iconPaths = label === 'Sửa' ? ACCOUNT_ACTION_PATHS.edit : ACCOUNT_ACTION_PATHS.delete;
        button.append(createSvgIcon(iconPaths, '1.7'));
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
        badge.dataset.color = account.labelColor ?? 'green';
        badge.textContent = account.label;
        badge.title = account.label;
        labelCell.append(badge);
      }
      row.append(email, secret, otpCell, actionCell, labelCell);
      tbody.append(row);
    }
    if (!dialog.open && focusedId && actionName) {
      const replacement = [...tbody.querySelectorAll<HTMLElement>('[data-action]')].find((element) =>
        element.dataset.action === actionName
        && element.closest<HTMLTableRowElement>('tr')?.dataset.accountId === focusedId);
      (replacement ?? addButton).focus();
    } else if (!dialog.open && focusedNav) {
      const replacementNav = [...projectNav.querySelectorAll<HTMLButtonElement>('.project-nav-item')]
        .find((button) => button.dataset.navKind === focusedNav.kind
          && (focusedNav.kind === 'all' || button.dataset.groupKey === focusedNav.key));
      (replacementNav ?? addButton).focus();
    }
    highlightEditing();
    updateShareAvailability();
    activeCounter = -1;
    refreshClock();
  }

  function refreshClock() {
    if (!alive) return;
    const now = Date.now();
    const { counter, remainingSeconds } = getTimeStep(now);
    const text = String(remainingSeconds);
    if (remaining.textContent !== text) remaining.textContent = text;
    timerElement.classList.toggle('is-urgent', remainingSeconds <= 5);
    timerElement.classList.toggle('is-warning', remainingSeconds <= 10 && remainingSeconds > 5);
    timerFill.style.transitionDuration = activeCounter === counter ? '' : '0s';
    timerFill.style.strokeDashoffset = String((now % 30_000) / 300);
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
    populateProjectSuggestions(fresh, loadProjectNames(window.localStorage));
    opener = addButton;
    dialogTitle.textContent = 'Thêm tài khoản';
    showError('');
    dialog.showModal();
    emailInput.focus();
  }

  function onCancel() { resetForm(); announce('Đã hủy thao tác.'); }
  function onDialogCancel(event: Event) { event.preventDefault(); onCancel(); }

  function onStorage(event: StorageEvent) {
    if (event.key === PROJECTS_STORAGE_KEY) {
      try { if (event.storageArea && event.storageArea !== window.localStorage) return; }
      catch { lockWrites('Không thể truy cập localStorage.'); return; }
      projectNames = loadProjectNames(window.localStorage);
      renderAccounts();
      if (projectDialog.open) {
        editingProjectKey = null;
        renderProjectList();
      }
      announce('Danh sách project đã cập nhật từ tab khác.');
      return;
    }
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    try { if (event.storageArea && event.storageArea !== window.localStorage) return; }
    catch { lockWrites('Không thể truy cập localStorage.'); return; }
    const result = readStorage();
    if (!result.ok) { lockWrites(result.message); return; }
    accounts = result.accounts;
    projectNames = loadProjectNames(window.localStorage);
    readOnlyError = '';
    submitButton.disabled = false;
    addButton.disabled = false;
    revision++;
    copyRequest++;
    resetForm();
    renderAccounts();
    if (projectDialog.open) {
      editingProjectKey = null;
      renderProjectList();
    }
    if (pendingImport) previewLinkImport(pendingImport, pendingMalformed, pendingProjectNames);
    announce('Dữ liệu đã cập nhật từ tab khác. Mọi thay đổi đang sửa đã được hủy.');
  }

  function setShareMessage(message: string, isError = false) {
    shareMessage.textContent = message;
    shareMessage.classList.toggle('is-error', isError);
  }

  function updateShareAvailability() {
    const blocked = Boolean(readOnlyError);
    for (const exportButton of [downloadExportButton, copyExportButton, copyLinkButton]) {
      exportButton.disabled = blocked || (accounts.length === 0 && projectNames.length === 0);
    }
    applyTextButton.disabled = blocked;
    importFile.disabled = blocked;
    applyLinkButton.disabled = blocked || pendingImport === null;
    manageProjectsButton.disabled = blocked;
    createProjectButton.disabled = blocked;
    newProjectNameInput.disabled = blocked;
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
    pendingProjectNames = [];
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

  function showProjectError(message: string) {
    projectError.textContent = message;
    projectError.hidden = !message;
    if (message) {
      projectMessage.textContent = '';
      projectMessage.hidden = true;
      projectMessage.classList.remove('is-error');
    }
  }

  function setProjectMessage(message: string) {
    projectMessage.textContent = message;
    projectMessage.hidden = !message;
    projectMessage.classList.remove('is-error');
    if (message) {
      projectError.textContent = '';
      projectError.hidden = true;
    }
  }

  function renderProjectList() {
    const disabled = Boolean(readOnlyError);
    const groups = projectGroups(accounts, projectNames)
      .filter((group): group is AccountGroup & { name: string } => group.name !== null);
    const rows: HTMLElement[] = [];
    for (const group of groups) {
      const row = document.createElement('div');
      row.className = 'project-row';
      row.dataset.projectKey = group.key;
      const count = document.createElement('span');
      count.className = `project-row-count${group.accounts.length === 0 ? ' is-zero' : ''}`;
      count.textContent = String(group.accounts.length);
      count.title = `${group.accounts.length} tài khoản`;
      count.setAttribute('aria-label', `${group.accounts.length} tài khoản`);
      const makeIconButton = (action: 'rename' | 'delete', label: string) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `icon-button project-action${action === 'delete' ? ' danger' : ''}`;
        button.dataset.projectAction = action;
        button.dataset.projectKey = group.key;
        button.setAttribute('aria-label', label);
        button.title = label;
        button.append(createSvgIcon(PROJECT_ACTION_PATHS[action]));
        button.disabled = disabled;
        return button;
      };
      const makeTextButton = (action: string, text: string, className: string) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = className;
        button.dataset.projectAction = action;
        button.dataset.projectKey = group.key;
        button.textContent = text;
        button.disabled = disabled;
        return button;
      };
      if (editingProjectKey === group.key) {
        row.classList.add('is-editing');
        const renameInput = document.createElement('input');
        renameInput.type = 'text';
        renameInput.className = 'project-rename-input';
        renameInput.value = group.name;
        renameInput.maxLength = 48;
        renameInput.autocomplete = 'off';
        renameInput.spellcheck = false;
        renameInput.setAttribute('aria-label', `Tên mới cho project ${group.name}`);
        row.append(
          renameInput,
          count,
          makeTextButton('save', 'Lưu', 'primary'),
          makeTextButton('cancel', 'Huỷ', 'secondary'),
        );
      } else {
        const nameElement = document.createElement('span');
        nameElement.className = 'project-row-name';
        nameElement.textContent = group.name;
        nameElement.title = group.name;
        row.append(
          nameElement,
          count,
          makeIconButton('rename', `Đổi tên ${group.name}`),
          makeIconButton('delete', `Xoá ${group.name}`),
        );
      }
      rows.push(row);
    }
    if (rows.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'project-empty';
      const title = document.createElement('strong');
      title.textContent = 'Chưa có project nào';
      const hint = document.createElement('span');
      hint.textContent = 'Nhập tên ở trên để tạo project đầu tiên.';
      empty.append(title, hint);
      projectList.replaceChildren(empty);
    } else {
      projectList.replaceChildren(...rows);
    }
    projectTotal.textContent = `${groups.length} project`;
  }

  function persistProjectUpdate(
    nextAccounts: Account[] | null, nextNames: string[], successMessage: string,
  ): boolean {
    if (nextAccounts) {
      try {
        saveAccounts(window.localStorage, nextAccounts);
      } catch (error) {
        showProjectError(error instanceof Error ? error.message : 'Không thể lưu tài khoản.');
        return false;
      }
      accounts = nextAccounts;
    }
    try {
      saveProjectNames(window.localStorage, nextNames);
    } catch (error) {
      projectNames = nextNames;
      revision++;
      copyRequest++;
      editingProjectKey = null;
      renderAccounts();
      renderProjectList();
      showProjectError(error instanceof Error ? error.message : 'Không thể lưu danh sách project.');
      return false;
    }
    projectNames = nextNames;
    revision++;
    copyRequest++;
    editingProjectKey = null;
    renderAccounts();
    renderProjectList();
    setProjectMessage(successMessage);
    return true;
  }

  function focusProjectAction(key: string, action: 'rename' | 'delete' = 'rename') {
    const row = [...projectList.querySelectorAll<HTMLElement>('.project-row')]
      .find((item) => item.dataset.projectKey === key);
    const target = row?.querySelector<HTMLButtonElement>(`button[data-project-action="${action}"]`);
    if (target && !target.disabled) target.focus();
    else newProjectNameInput.focus();
  }

  function focusFirstProjectAction() {
    const target = projectList.querySelector<HTMLButtonElement>('button[data-project-action="rename"]:not(:disabled)');
    (target ?? newProjectNameInput).focus();
  }

  function cancelProjectRename(key: string) {
    editingProjectKey = null;
    renderProjectList();
    showProjectError('');
    focusProjectAction(key, 'rename');
  }

  function saveProjectRename(key: string, value: string, input?: HTMLInputElement | null) {
    const fresh = freshAccounts();
    if (!fresh) return;
    const names = loadProjectNames(window.localStorage);
    projectNames = names;
    try {
      const result = renameProject(fresh, names, key, value);
      if (selectedProjectKey === key) selectedProjectKey = projectGroupKey(value);
      if (!persistProjectUpdate(result.accounts, result.projectNames, 'Đã đổi tên project.')) return;
      focusProjectAction(projectGroupKey(value), 'rename');
    } catch (error) {
      input?.setAttribute('aria-invalid', 'true');
      input?.focus();
      showProjectError(error instanceof Error ? error.message : 'Không thể đổi tên project.');
    }
  }

  function openProjectManager() {
    projectOpener = manageProjectsButton;
    editingProjectKey = null;
    projectNames = loadProjectNames(window.localStorage);
    projectError.textContent = '';
    projectError.hidden = true;
    projectMessage.textContent = '';
    projectMessage.hidden = true;
    projectMessage.classList.remove('is-error');
    newProjectNameInput.removeAttribute('aria-invalid');
    renderProjectList();
    if (!projectDialog.open) projectDialog.showModal();
    newProjectNameInput.focus();
  }

  function closeProjectManager() {
    if (projectDialog.open) projectDialog.close();
    editingProjectKey = null;
    projectError.textContent = '';
    projectError.hidden = true;
    projectMessage.textContent = '';
    projectMessage.hidden = true;
    projectMessage.classList.remove('is-error');
    const target = projectOpener;
    projectOpener = undefined;
    if (alive && target) (target.isConnected ? target : manageProjectsButton).focus();
  }

  function onCreateProject(event: SubmitEvent) {
    event.preventDefault();
    const fresh = freshAccounts();
    if (!fresh) return;
    const names = loadProjectNames(window.localStorage);
    projectNames = names;
    newProjectNameInput.removeAttribute('aria-invalid');
    try {
      const nextNames = addProject(fresh, names, newProjectNameInput.value);
      if (persistProjectUpdate(null, nextNames, 'Đã thêm project.')) newProjectNameInput.value = '';
    } catch (error) {
      newProjectNameInput.setAttribute('aria-invalid', 'true');
      newProjectNameInput.focus();
      showProjectError(error instanceof Error ? error.message : 'Không thể thêm project.');
    }
  }

  function onProjectListClick(event: Event) {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-project-action]');
    if (!button || button.disabled) return;
    const action = button.dataset.projectAction;
    const key = button.dataset.projectKey ?? '';
    if (action === 'rename') {
      editingProjectKey = key;
      renderProjectList();
      const renameInput = projectList.querySelector<HTMLInputElement>('.project-rename-input');
      renameInput?.focus();
      renameInput?.select();
      return;
    }
    if (action === 'cancel') {
      cancelProjectRename(key);
      return;
    }
    if (action === 'save') {
      const renameInput = button.closest<HTMLElement>('.project-row')
        ?.querySelector<HTMLInputElement>('.project-rename-input');
      if (!renameInput) return;
      saveProjectRename(key, renameInput.value, renameInput);
      return;
    }
    if (action === 'delete') {
      const group = projectGroups(accounts, projectNames)
        .find((item) => item.key === key && item.name !== null);
      if (!group?.name) return;
      const confirmText = group.accounts.length
        ? `Xoá project ${group.name}? ${group.accounts.length} tài khoản sẽ về Chưa phân loại.`
        : `Xoá project ${group.name}?`;
      if (!window.confirm(confirmText)) return;
      const fresh = freshAccounts();
      if (!fresh) return;
      const names = loadProjectNames(window.localStorage);
      projectNames = names;
      const freshGroup = projectGroups(fresh, names).find((item) => item.key === key && item.name !== null);
      if (!freshGroup?.name || freshGroup.accounts.length !== group.accounts.length) {
        editingProjectKey = null;
        renderProjectList();
        showProjectError('Project đã thay đổi ở tab khác. Hãy kiểm tra lại trước khi xoá.');
        return;
      }
      try {
        const result = clearProject(fresh, names, key);
        if (selectedProjectKey === key) selectedProjectKey = null;
        if (persistProjectUpdate(result.accounts, result.projectNames, 'Đã xoá project.')) focusFirstProjectAction();
      } catch (error) {
        showProjectError(error instanceof Error ? error.message : 'Không thể xoá project.');
      }
    }
  }

  function onProjectListKeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    const input = (event.target as Element).closest<HTMLInputElement>('.project-rename-input');
    if (!input) return;
    const key = input.closest<HTMLElement>('.project-row')?.dataset.projectKey ?? '';
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Enter') saveProjectRename(key, input.value, input);
    else cancelProjectRename(key);
  }

  function onProjectListInput(event: Event) {
    const input = (event.target as Element).closest<HTMLInputElement>('.project-rename-input');
    if (!input) return;
    input.removeAttribute('aria-invalid');
    if (!projectError.hidden) showProjectError('');
  }

  function onNewProjectInput() {
    newProjectNameInput.removeAttribute('aria-invalid');
    if (!projectError.hidden) showProjectError('');
  }

  function onProjectDialogCancel(event: Event) {
    event.preventDefault();
    if (editingProjectKey !== null) {
      cancelProjectRename(editingProjectKey);
      return;
    }
    closeProjectManager();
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
    const ok = await writeClipboard(serializeExport(accounts, undefined, projectNames));
    if (!alive) return;
    if (ok) setShareMessage('Đã copy JSON. Nội dung chứa secret, hãy giữ cẩn thận.');
    else setShareMessage('Không thể copy JSON. Hãy kiểm tra quyền clipboard, mở trang qua HTTPS và thử lại.', true);
  }

  async function onCopyShareLink() {
    const result = await encodeShareLink(buildShareBaseUrl(window.location), accounts, undefined, projectNames);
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
      const blob = new Blob([serializeExport(accounts, undefined, projectNames)], { type: 'application/json' });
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

  function importEntries(
    entries: readonly AccountInput[], malformed: number, importedNames: readonly string[] = [],
  ): boolean {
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
    const mergedNames = mergeProjectNames(loadProjectNames(window.localStorage), importedNames);
    let namesError = false;
    if (JSON.stringify(mergedNames) !== JSON.stringify(projectNames)) {
      try {
        saveProjectNames(window.localStorage, mergedNames);
        projectNames = mergedNames;
        renderAccounts();
      } catch {
        namesError = true;
      }
    }
    const parts = [];
    if (added > 0) parts.push(`thêm ${added}`);
    parts.push(`bỏ qua ${duplicates} trùng`);
    if (invalidTotal > 0) parts.push(`${invalidTotal} dòng lỗi`);
    const summary = added > 0 ? `Đã nhập: ${parts.join(' · ')}.` : `Không có tài khoản mới: ${parts.join(' · ')}.`;
    setShareMessage(namesError ? `${summary} Danh sách project chưa lưu được.` : summary, namesError);
    hideLinkPreview();
    updateShareAvailability();
    return true;
  }

  function applyImportResult(result: Result<ParsedImport>) {
    if (!result.ok) { setShareMessage(result.message, true); return; }
    importEntries(result.value.entries, result.value.malformed, result.value.projectNames);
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

  function previewLinkImport(
    entries: readonly AccountInput[], malformed: number, importedNames: readonly string[] = [],
  ) {
    pendingImport = [...entries];
    pendingMalformed = malformed;
    pendingProjectNames = [...importedNames];
    let counter = 0;
    const result = mergeAccounts(accounts, entries, () => `preview-${++counter}`);
    if (result.ok) {
      const { added, duplicates, invalid } = result.value;
      const parts = [`thêm ${added}`, `bỏ qua ${duplicates} trùng`];
      const invalidTotal = invalid + malformed;
      if (invalidTotal > 0) parts.push(`${invalidTotal} dòng lỗi`);
      linkPreviewCount.textContent = `Link chứa ${entries.length + malformed} tài khoản · ${parts.join(' · ')}.`;
    } else {
      linkPreviewCount.textContent = result.message;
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
    previewLinkImport(result.value.entries, result.value.malformed, result.value.projectNames);
    setShareMessage('Kiểm tra số lượng rồi chọn Nhập từ link để thêm vào trình duyệt này.');
    applyLinkButton.focus();
  }

  function onApplyLink() {
    if (!pendingImport) { setShareMessage('Không còn dữ liệu từ link để nhập.', true); return; }
    importEntries(pendingImport, pendingMalformed, pendingProjectNames);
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

  setPreference('collapsed');
  setPreference('compact');
  collapse.addEventListener('click', toggleSidebar);
  expand.addEventListener('click', toggleSidebar);
  compact.addEventListener('click', toggleCompact);
  const initial = readStorage();
  if (initial.ok) {
    accounts = initial.accounts;
    projectNames = loadProjectNames(window.localStorage);
    renderAccounts();
  }
  else lockWrites(initial.message);
  addButton.addEventListener('click', beginAdd);
  closeButton.addEventListener('click', onCancel);
  dialog.addEventListener('cancel', onDialogCancel);
  form.addEventListener('submit', onSubmit);
  cancelButton.addEventListener('click', onCancel);
  window.addEventListener('storage', onStorage);
  window.addEventListener('focus', refreshClock);
  document.addEventListener('visibilitychange', refreshClock);
  manageProjectsButton.addEventListener('click', openProjectManager);
  closeProjectsButton.addEventListener('click', closeProjectManager);
  projectDialog.addEventListener('cancel', onProjectDialogCancel);
  createProjectForm.addEventListener('submit', onCreateProject);
  projectList.addEventListener('click', onProjectListClick);
  projectList.addEventListener('keydown', onProjectListKeydown);
  projectList.addEventListener('input', onProjectListInput);
  newProjectNameInput.addEventListener('input', onNewProjectInput);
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
    collapse.removeEventListener('click', toggleSidebar);
    expand.removeEventListener('click', toggleSidebar);
    compact.removeEventListener('click', toggleCompact);
    clearCopyFeedback();
    if (dialog.open) dialog.close();
    if (shareDialog.open) shareDialog.close();
    if (projectDialog.open) projectDialog.close();
    addButton.removeEventListener('click', beginAdd);
    closeButton.removeEventListener('click', onCancel);
    dialog.removeEventListener('cancel', onDialogCancel);
    form.removeEventListener('submit', onSubmit);
    cancelButton.removeEventListener('click', onCancel);
    manageProjectsButton.removeEventListener('click', openProjectManager);
    closeProjectsButton.removeEventListener('click', closeProjectManager);
    projectDialog.removeEventListener('cancel', onProjectDialogCancel);
    createProjectForm.removeEventListener('submit', onCreateProject);
    projectList.removeEventListener('click', onProjectListClick);
    projectList.removeEventListener('keydown', onProjectListKeydown);
    projectList.removeEventListener('input', onProjectListInput);
    newProjectNameInput.removeEventListener('input', onNewProjectInput);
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
