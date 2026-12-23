// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  LINK_WARN_LENGTH, MAX_LINK_PAYLOAD, decodeShareLink, encodeShareLink,
} from '../src/share';
import type { Account } from '../src/accounts';

const first: Account = { id: 'a', email: 'tester@example.com', secret: 'JBSWY3DPEHPK3PXP', label: 'Ví chính · UAT', project: 'Project A' };
const second: Account = { id: 'b', email: 'other@example.com', secret: 'GEZDGNBVGY3TQOJQ' };

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function gzip(text: string): Promise<string> {
  const stream = new Blob([new TextEncoder().encode(text)]).stream().pipeThrough(new CompressionStream('gzip'));
  return toBase64Url(new Uint8Array(await new Response(stream).arrayBuffer()));
}

function hashOf(url: string): string {
  return url.slice(url.indexOf('#'));
}

function accounts(count: number): Account[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `id-${index}`,
    email: `tester${index}@example.com`,
    secret: `JBSWY3DP${'ABCDEFGHJKLMNPQRST'[index % 19]}${'234567'[index % 6]}PXP`,
  }));
}

afterEach(() => vi.unstubAllGlobals());

describe('share link encoding', () => {
  it('round-trips through gzip and keeps unicode labels', async () => {
    const result = await encodeShareLink('https://2fa.example.com/', [first, second]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.url.startsWith('https://2fa.example.com/#import=1z.')).toBe(true);
    expect(result.warning).toBeUndefined();

    const decoded = await decodeShareLink(hashOf(result.url));
    expect(decoded).toEqual({
      ok: true,
      value: {
        entries: [
          { email: first.email, secret: first.secret, label: first.label, project: first.project },
          { email: second.email, secret: second.secret },
        ],
        malformed: 0,
        projectNames: [],
      },
    });
  });

  it('round-trips registered project names through a share link', async () => {
    const result = await encodeShareLink('', [first], undefined, ['Project A', 'Empty']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const decoded = await decodeShareLink(hashOf(result.url));
    expect(decoded).toMatchObject({ ok: true, value: { projectNames: ['Project A', 'Empty'] } });
  });

  it('shares a projects-only payload with no accounts', async () => {
    const result = await encodeShareLink('', [], undefined, ['Empty']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const decoded = await decodeShareLink(hashOf(result.url));
    expect(decoded).toMatchObject({ ok: true, value: { entries: [], projectNames: ['Empty'] } });
  });

  it('falls back to the unencoded-prefix marker when compression is unavailable', async () => {
    vi.stubGlobal('CompressionStream', undefined);
    const result = await encodeShareLink('', [first]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.url.startsWith('#import=1j.')).toBe(true);
    await expect(decodeShareLink(hashOf(result.url))).resolves
      .toMatchObject({ ok: true, value: { entries: [{ email: first.email }] } });
  });

  it('always keeps the compressed form when it is shorter', async () => {
    const result = await encodeShareLink('', accounts(20));
    if (!result.ok) throw new Error(result.message);
    expect(result.url).toContain('#import=1z.');
    expect(result.url.length).toBeLessThan(LINK_WARN_LENGTH);
  });

  it('warns on long links and refuses payloads over the cap', async () => {
    vi.stubGlobal('CompressionStream', undefined);
    const long = await encodeShareLink('', accounts(40));
    if (!long.ok) throw new Error(long.message);
    expect(long.url.length).toBeGreaterThan(LINK_WARN_LENGTH);
    expect(long.warning).toContain('chat');

    const tooLong = await encodeShareLink('', accounts(150));
    expect(tooLong).toMatchObject({ ok: false });
    if (!tooLong.ok) expect(tooLong.message).toContain(String(MAX_LINK_PAYLOAD));
  });

  it('refuses to build a link without accounts', async () => {
    await expect(encodeShareLink('', [])).resolves.toEqual({ ok: false, message: 'Chưa có tài khoản để chia sẻ.' });
  });
});

describe('share link decoding', () => {
  it('rejects unknown parameters, markers and broken base64', async () => {
    await expect(decodeShareLink('#other=1')).resolves
      .toEqual({ ok: false, message: 'Link không chứa dữ liệu chia sẻ.' });
    await expect(decodeShareLink('#import=9x.abcd')).resolves
      .toEqual({ ok: false, message: 'Link chia sẻ không đúng định dạng.' });
    await expect(decodeShareLink('#import=1j.!!!!')).resolves.toMatchObject({ ok: false });
  });

  it('reports unsupported decompression instead of silently skipping data', async () => {
    const result = await encodeShareLink('', accounts(20));
    if (!result.ok) throw new Error(result.message);
    expect(result.url).toContain('#import=1z.');
    vi.stubGlobal('DecompressionStream', undefined);
    const decoded = await decodeShareLink(hashOf(result.url));
    expect(decoded).toMatchObject({ ok: false });
    if (!decoded.ok) expect(decoded.message).toContain('giải nén');
  });

  it('stops a decompression bomb at the import size limit', async () => {
    const payload = await gzip('a'.repeat(300_000));
    const decoded = await decodeShareLink(`#import=1z.${payload}`);
    expect(decoded).toEqual({ ok: false, message: 'Nội dung link chia sẻ quá lớn.' });
  });

  it('rejects a payload longer than the link cap before decoding', async () => {
    const decoded = await decodeShareLink(`#import=1j.${'A'.repeat(MAX_LINK_PAYLOAD + 1)}`);
    expect(decoded).toEqual({ ok: false, message: 'Link chia sẻ quá dài để xử lý.' });
  });

  it('reports invalid base64 and non-JSON payloads', async () => {
    const notJson = await decodeShareLink(`#import=1j.${toBase64Url(new TextEncoder().encode('nope'))}`);
    expect(notJson).toEqual({ ok: false, message: 'Nội dung không phải JSON hợp lệ.' });
  });
});
