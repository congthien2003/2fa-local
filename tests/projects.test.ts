import { beforeEach, describe, expect, it } from 'vitest';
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
