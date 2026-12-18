import type { Account } from './accounts';

export type AccountGroup = { key: string; name: string | null; accounts: Account[] };

export function projectGroupKey(project: string | undefined): string {
  return project?.trim().toLowerCase() ?? '';
}

export function groupAccounts(accounts: readonly Account[]): AccountGroup[] {
  const groups: AccountGroup[] = [];
  const byKey = new Map<string, AccountGroup>();
  const uncategorized: Account[] = [];
  for (const account of accounts) {
    const key = projectGroupKey(account.project);
    if (!key) {
      uncategorized.push(account);
      continue;
    }
    let group = byKey.get(key);
    if (!group) {
      group = { key, name: account.project?.trim() ?? null, accounts: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    group.accounts.push(account);
  }
  if (uncategorized.length) groups.push({ key: '', name: null, accounts: uncategorized });
  return groups;
}
