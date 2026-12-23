import { describe, expect, it } from 'vitest';
import {
  addProject, clearProject, groupAccounts, projectGroupKey, projectGroups,
  renameProject, validateProjectName,
} from '../src/groups';
import type { Account } from '../src/accounts';

const a = (id: string, project?: string): Account =>
  ({ id, email: `${id}@example.com`, secret: 'MY', ...(project ? { project } : {}) });

describe('projectGroupKey', () => {
  it('trims and lowercases, mapping missing projects to the empty key', () => {
    expect(projectGroupKey('  Project A ')).toBe('project a');
    expect(projectGroupKey('UAT')).toBe('uat');
    expect(projectGroupKey(undefined)).toBe('');
    expect(projectGroupKey('   ')).toBe('');
  });
});

describe('groupAccounts', () => {
  it('groups by case-insensitive project in first-appearance order, uncategorized last', () => {
    const accounts = [a('1'), a('2', 'Project B'), a('3', 'Project A'), a('4', 'project b'), a('5')];
    const groups = groupAccounts(accounts);
    expect(groups.map((g) => [g.key, g.name, g.accounts.map((x) => x.id)])).toEqual([
      ['project b', 'Project B', ['2', '4']],
      ['project a', 'Project A', ['3']],
      ['', null, ['1', '5']],
    ]);
  });

  it('returns no groups for an empty list and one uncategorized group when nothing is projected', () => {
    expect(groupAccounts([])).toEqual([]);
    expect(groupAccounts([a('1'), a('2')])).toEqual([
      { key: '', name: null, accounts: [a('1'), a('2')] },
    ]);
  });
});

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
