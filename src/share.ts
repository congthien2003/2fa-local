import { accountFields, normalizeLabelColor, validateAccount } from './accounts';
import type { Account, AccountInput } from './accounts';
import { normalizeProjectNames } from './projects';
import { normalizeSecret } from './totp';

export const SHARE_PARAM = 'import';
export const MAX_IMPORT_BYTES = 256 * 1024;
export const MAX_IMPORT_ENTRIES = 200;
export const MAX_TOTAL_ACCOUNTS = 500;
export const MAX_LINK_PAYLOAD = 6000;
export const LINK_WARN_LENGTH = 2000;

export type ExportPayload = {
  app: '2fa-local';
  version: 1;
  exportedAt: string;
  accounts: AccountInput[];
  projects?: string[];
};

type Ok<T> = { ok: true; value: T };
type Fail = { ok: false; message: string };
export type Result<T> = Ok<T> | Fail;

export type ParsedImport = { entries: AccountInput[]; malformed: number; projectNames: string[] };

export type MergeOutcome = {
  accounts: Account[];
  added: number;
  duplicates: number;
  invalid: number;
};

export type ShareLinkResult =
  | { ok: true; url: string; warning?: string }
  | { ok: false; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createExportPayload(
  accounts: readonly Account[], now: Date = new Date(), projects: readonly string[] = [],
): ExportPayload {
  const projectNames = normalizeProjectNames(projects);
  return {
    app: '2fa-local',
    version: 1,
    exportedAt: now.toISOString(),
    accounts: accounts.map(accountFields),
    ...(projectNames.length ? { projects: projectNames } : {}),
  };
}

export function serializeExport(
  accounts: readonly Account[], now: Date = new Date(), projects: readonly string[] = [],
): string {
  return JSON.stringify(createExportPayload(accounts, now, projects), null, 2);
}

function trimOptionalText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().slice(0, 48);
  return trimmed ? trimmed : undefined;
}

export function parseImportPayload(value: unknown): Result<ParsedImport> {
  if (!isRecord(value)) return { ok: false, message: 'Dữ liệu nhập không phải một object JSON.' };
  if (value.app !== undefined && value.app !== '2fa-local') {
    return { ok: false, message: 'File này không phải dữ liệu của 2fa-local.' };
  }
  if (value.version !== 1) return { ok: false, message: 'Chỉ hỗ trợ dữ liệu phiên bản 1.' };
  if (!Array.isArray(value.accounts)) return { ok: false, message: 'Dữ liệu nhập thiếu danh sách accounts.' };
  if (value.accounts.length > MAX_IMPORT_ENTRIES) {
    return { ok: false, message: `Mỗi lần chỉ nhập tối đa ${MAX_IMPORT_ENTRIES} tài khoản.` };
  }
  const entries: AccountInput[] = [];
  let malformed = 0;
  for (const item of value.accounts) {
    if (!isRecord(item) || typeof item.email !== 'string' || typeof item.secret !== 'string'
      || (item.label !== undefined && typeof item.label !== 'string')
      || (item.project !== undefined && typeof item.project !== 'string')) {
      malformed++;
      continue;
    }
    entries.push({
      email: item.email, secret: item.secret,
      labelColor: normalizeLabelColor(item.labelColor),
      label: trimOptionalText(item.label), project: trimOptionalText(item.project),
    });
  }
  if (value.accounts.length > 0 && entries.length === 0) {
    return { ok: false, message: 'Không có dòng nào đúng định dạng (cần email và secret).' };
  }
  return { ok: true, value: { entries, malformed, projectNames: normalizeProjectNames(value.projects) } };
}

export function parseImportText(text: string): Result<ParsedImport> {
  if (new TextEncoder().encode(text).length > MAX_IMPORT_BYTES) {
    return { ok: false, message: 'Nội dung nhập quá lớn (tối đa 256 KB).' };
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, message: 'Nội dung không phải JSON hợp lệ.' };
  }
  return parseImportPayload(value);
}

export function mergeAccounts(
  existing: readonly Account[],
  entries: readonly AccountInput[],
  newId: () => string = () => crypto.randomUUID(),
): Result<MergeOutcome> {
  if (existing.length + entries.length > MAX_TOTAL_ACCOUNTS) {
    return { ok: false, message: `Chỉ hỗ trợ tối đa ${MAX_TOTAL_ACCOUNTS} tài khoản trên mỗi trình duyệt.` };
  }
  const merged: Account[] = [...existing];
  const usedIds = new Set(existing.map((account) => account.id));
  let added = 0;
  let duplicates = 0;
  let invalid = 0;
  for (const entry of entries) {
    const email = typeof entry.email === 'string' ? entry.email.trim() : '';
    let secret: string;
    try {
      secret = normalizeSecret(typeof entry.secret === 'string' ? entry.secret : '');
    } catch {
      invalid++;
      continue;
    }
    // The duplicate key matches validateAccount: email case-insensitive, secret already normalized.
    if (merged.some((account) => account.email.toLowerCase() === email.toLowerCase() && account.secret === secret)) {
      duplicates++;
      continue;
    }
    let normalized: AccountInput;
    try {
      normalized = validateAccount({
        labelColor: entry.labelColor,
        email, secret, label: trimOptionalText(entry.label), project: trimOptionalText(entry.project),
      }, merged);
    } catch {
      invalid++;
      continue;
    }
    let id = newId();
    for (let attempt = 0; usedIds.has(id) && attempt < 100; attempt++) id = newId();
    if (!id || usedIds.has(id)) {
      invalid++;
      continue;
    }
    usedIds.add(id);
    merged.push({ id, ...normalized });
    added++;
  }
  return { ok: true, value: { accounts: merged, added, duplicates, invalid } };
}

const BASE64_URL = /^[A-Za-z0-9_-]+$/;

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  if (!BASE64_URL.test(text)) throw new Error('Dữ liệu link chia sẻ không hợp lệ.');
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const padding = '='.repeat((4 - base64.length % 4) % 4);
  const binary = atob(base64 + padding);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function copyBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return copy;
}

async function gzipBytes(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([copyBytes(bytes)]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

async function gunzipBytes(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Trình duyệt chưa hỗ trợ giải nén link chia sẻ. Hãy nhập bằng file JSON.');
  }
  const stream = new Blob([copyBytes(bytes)]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = new Uint8Array(value);
    total += chunk.length;
    // Guards against a small compressed payload expanding far beyond the import limit.
    if (total > MAX_IMPORT_BYTES) {
      await reader.cancel();
      throw new Error('Nội dung link chia sẻ quá lớn.');
    }
    chunks.push(chunk);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

export function buildShareBaseUrl(location: Pick<Location, 'origin' | 'pathname'>): string {
  const origin = location.origin && location.origin !== 'null' ? location.origin : '';
  return `${origin}${location.pathname}`;
}

export async function encodeShareLink(
  baseUrl: string, accounts: readonly Account[], now: Date = new Date(), projects: readonly string[] = [],
): Promise<ShareLinkResult> {
  const projectNames = normalizeProjectNames(projects);
  if (!accounts.length && !projectNames.length) return { ok: false, message: 'Chưa có tài khoản để chia sẻ.' };
  const bytes = new TextEncoder().encode(JSON.stringify(createExportPayload(accounts, now, projectNames)));
  const plain = toBase64Url(bytes);
  let payload = `1j.${plain}`;
  const compressed = await gzipBytes(bytes);
  if (compressed) {
    const encoded = toBase64Url(compressed);
    if (encoded.length <= plain.length) payload = `1z.${encoded}`;
  }
  if (payload.length > MAX_LINK_PAYLOAD) {
    return {
      ok: false,
      message: `Danh sách quá lớn để chia sẻ bằng link (tối đa ${MAX_LINK_PAYLOAD} ký tự). Hãy dùng file JSON.`,
    };
  }
  const url = `${baseUrl}#${SHARE_PARAM}=${payload}`;
  return {
    ok: true,
    url,
    ...(url.length > LINK_WARN_LENGTH
      ? { warning: 'Link khá dài; một số ứng dụng chat có thể cắt bớt. Hãy kiểm tra người nhận mở được link.' }
      : {}),
  };
}

export async function decodeShareLink(hash: string): Promise<Result<ParsedImport>> {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const prefix = `${SHARE_PARAM}=`;
  if (!raw.startsWith(prefix)) return { ok: false, message: 'Link không chứa dữ liệu chia sẻ.' };
  const payload = raw.slice(prefix.length);
  if (payload.length > MAX_LINK_PAYLOAD) return { ok: false, message: 'Link chia sẻ quá dài để xử lý.' };
  const dot = payload.indexOf('.');
  const marker = payload.slice(0, dot);
  if (dot < 0 || (marker !== '1j' && marker !== '1z')) {
    return { ok: false, message: 'Link chia sẻ không đúng định dạng.' };
  }
  let bytes: Uint8Array;
  try {
    bytes = fromBase64Url(payload.slice(dot + 1));
    if (marker === '1z') bytes = await gunzipBytes(bytes);
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Dữ liệu link chia sẻ không hợp lệ.' };
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, message: 'Nội dung link chia sẻ không phải UTF-8 hợp lệ.' };
  }
  return parseImportText(text);
}
