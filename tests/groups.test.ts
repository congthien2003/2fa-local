import { describe, expect, it } from 'vitest';
import { groupAccounts, projectGroupKey } from '../src/groups';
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
