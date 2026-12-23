import { describe, expect, it } from 'vitest';
import {
  MAX_IMPORT_BYTES, MAX_IMPORT_ENTRIES, MAX_TOTAL_ACCOUNTS, buildShareBaseUrl,
  createExportPayload, mergeAccounts, parseImportPayload, parseImportText, serializeExport,
} from '../src/share';
import type { Account } from '../src/accounts';

const first: Account = { id: 'a', email: 'tester@example.com', secret: 'JBSWY3DPEHPK3PXP' };
const second: Account = { id: 'b', email: 'other@example.com', secret: 'MY', label: 'UAT', project: 'Project A' };

function ids() {
  let counter = 0;
  return () => `new-${++counter}`;
}

describe('export payload', () => {
  it('omits browser ids and keeps email, secret and label', () => {
    const payload = createExportPayload([first, second], new Date('2026-01-02T03:04:05.000Z'));
    expect(payload).toEqual({
      app: '2fa-local',
      version: 1,
      exportedAt: '2026-01-02T03:04:05.000Z',
      accounts: [
        { email: first.email, secret: first.secret },
        { email: second.email, secret: second.secret, label: 'UAT', project: 'Project A' },
      ],
    });
    expect(JSON.parse(serializeExport([first]))).not.toHaveProperty('accounts.0.id');
    expect(serializeExport([first])).toContain('\n  "version": 1');
  });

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
        projectNames: [],
      },
    });
    if (!parsed.ok) return;
    const merged = mergeAccounts([], parsed.value.entries, ids());
    expect(merged).toMatchObject({ ok: true, value: { added: 2 } });
    if (merged.ok) expect(merged.value.accounts.map((a) => a.project)).toEqual(['Project B', 'x'.repeat(48)]);
  });
});

describe('import parsing', () => {
  it('accepts an export file and a raw storage backup', () => {
    const exported = parseImportText(JSON.stringify(createExportPayload([first, second])));
    expect(exported).toEqual({
      ok: true,
      value: { entries: [{ email: first.email, secret: first.secret }, { email: second.email, secret: second.secret, label: 'UAT', project: 'Project A' }], malformed: 0, projectNames: [] },
    });
    expect(parseImportText(JSON.stringify({ version: 1, accounts: [first] }))).toEqual({
      ok: true, value: { entries: [{ email: first.email, secret: first.secret }], malformed: 0, projectNames: [] },
    });
  });

  it('counts malformed rows instead of failing the whole payload', () => {
    const result = parseImportText(JSON.stringify({
      version: 1,
      accounts: [{ email: first.email, secret: first.secret }, { email: 5 }, 'nope', { email: 'x@y.z' }],
    }));
    expect(result).toEqual({ ok: true, value: { entries: [{ email: first.email, secret: first.secret }], malformed: 3, projectNames: [] } });
  });

  it('rejects invalid JSON, unsupported versions, foreign apps and missing lists', () => {
    expect(parseImportText('{broken')).toEqual({ ok: false, message: 'Nội dung không phải JSON hợp lệ.' });
    expect(parseImportPayload({ version: 2, accounts: [] })).toMatchObject({ ok: false });
    expect(parseImportPayload({ app: 'other', version: 1, accounts: [] })).toMatchObject({ ok: false });
    expect(parseImportPayload({ version: 1 })).toMatchObject({ ok: false });
    expect(parseImportPayload([])).toMatchObject({ ok: false });
    expect(parseImportPayload({ version: 1, accounts: [{ email: 1 }] })).toEqual({
      ok: false, message: 'Không có dòng nào đúng định dạng (cần email và secret).',
    });
  });

  it('enforces the entry and size limits', () => {
    const many = Array.from({ length: MAX_IMPORT_ENTRIES + 1 }, (_, index) => ({
      email: `t${index}@example.com`, secret: 'MY',
    }));
    expect(parseImportPayload({ version: 1, accounts: many }))
      .toEqual({ ok: false, message: `Mỗi lần chỉ nhập tối đa ${MAX_IMPORT_ENTRIES} tài khoản.` });
    expect(parseImportText('x'.repeat(MAX_IMPORT_BYTES + 1))).toMatchObject({ ok: false });
    expect(parseImportPayload({ version: 1, accounts: [] })).toEqual({ ok: true, value: { entries: [], malformed: 0, projectNames: [] } });
  });
});

describe('merge', () => {
  it('appends new accounts with fresh ids and keeps existing order', () => {
    const existing = [first, second];
    const result = mergeAccounts(existing, [
      { email: ' new@example.com ', secret: ' my====== ' },
      { email: 'tester@example.com', secret: 'GEZDGNBVGY3TQOJQ' },
    ], ids());
    expect(result).toMatchObject({ ok: true, value: { added: 2, duplicates: 0, invalid: 0 } });
    if (!result.ok) return;
    expect(result.value.accounts.map((account) => account.id)).toEqual(['a', 'b', 'new-1', 'new-2']);
    expect(result.value.accounts[2]).toEqual({ id: 'new-1', email: 'new@example.com', secret: 'MY' });
    expect(result.value.accounts[3]).toEqual({ id: 'new-2', email: 'tester@example.com', secret: 'GEZDGNBVGY3TQOJQ' });
    expect(existing).toEqual([first, second]);
  });

  it('skips duplicates by normalized email and secret, including inside the same import', () => {
    const result = mergeAccounts([first], [
      { email: 'TESTER@example.com', secret: ' jbswy3dpehpk3pxp ' },
      { email: 'dup@example.com', secret: 'MY' },
      { email: 'DUP@example.com ', secret: 'my' },
    ], ids());
    expect(result).toMatchObject({ ok: true, value: { added: 1, duplicates: 2, invalid: 0 } });
  });

  it('counts invalid rows, truncates long labels and never mutates the input', () => {
    const entries = [
      { email: 'bad', secret: 'MY' },
      { email: 'a@b.example', secret: '!!!' },
      { email: 'label@example.com', secret: 'MY', label: 'x'.repeat(60) },
    ];
    const result = mergeAccounts([first], entries, ids());
    expect(result).toMatchObject({ ok: true, value: { added: 1, duplicates: 0, invalid: 2 } });
    if (!result.ok) return;
    expect(result.value.accounts[1].label).toBe('x'.repeat(48));
    expect(entries[2].label).toHaveLength(60);
  });

  it('refuses to exceed the total account limit', () => {
    const existing = Array.from({ length: MAX_TOTAL_ACCOUNTS }, (_, index) => ({
      id: `id-${index}`, email: `t${index}@example.com`, secret: 'MY',
    }));
    expect(mergeAccounts(existing, [{ email: 'extra@example.com', secret: 'MY' }]))
      .toEqual({ ok: false, message: `Chỉ hỗ trợ tối đa ${MAX_TOTAL_ACCOUNTS} tài khoản trên mỗi trình duyệt.` });
  });

  it('keeps generating ids until it finds an unused one', () => {
    const sequence = ['a', 'a', 'fresh'];
    let index = 0;
    const result = mergeAccounts([first], [{ email: 'other@example.com', secret: 'MY' }], () => sequence[index++] ?? 'fallback');
    expect(result).toMatchObject({ ok: true, value: { added: 1 } });
    if (result.ok) expect(result.value.accounts[1].id).toBe('fresh');
  });
});

describe('share base url', () => {
  it('drops query strings and hashes', () => {
    expect(buildShareBaseUrl({ origin: 'https://2fa.example.com', pathname: '/app/' })).toBe('https://2fa.example.com/app/');
    expect(buildShareBaseUrl({ origin: 'null', pathname: '/x.html' })).toBe('/x.html');
  });
});
