// @vitest-environment node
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

describe('fixed OTP column', () => {
  it('fixes the OTP column and chip geometry in CSS', () => {
    expect(styles).toContain('table-layout: fixed');
    expect(styles).toMatch(/\.col-otp \{ width: 150px; \}/);
    expect(styles).toMatch(/\.otp \{[^}]*width: 118px; height: 38px/);
  });

  it('truncates email and secret cells instead of overflowing into the next column', () => {
    expect(styles).toMatch(/\.account-email, \.secret \{[^}]*overflow: hidden; text-overflow: ellipsis/);
  });

  it('keeps disabled OTP states at full contrast over the tint', () => {
    expect(styles).toMatch(/\.otp:disabled \{[^}]*opacity: 1/);
  });
});
