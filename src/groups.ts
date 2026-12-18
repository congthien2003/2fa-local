import type { Account } from './accounts';

export type AccountGroup = { key: string; name: string | null; accounts: Account[] };

export function projectGroupKey(project: string | undefined): string {
  return project?.trim().toLowerCase() ?? '';
}

export function projectGroups(
  accounts: readonly Account[], registeredNames: readonly string[],
): AccountGroup[] {
  const groups: AccountGroup[] = [];
  const byKey = new Map<string, AccountGroup>();
  for (const rawName of registeredNames) {
    const name = rawName.trim();
    if (!name) continue;
    const key = projectGroupKey(name);
    if (byKey.has(key)) continue;
    const group: AccountGroup = { key, name, accounts: [] };
    byKey.set(key, group);
    groups.push(group);
  }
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

export function groupAccounts(accounts: readonly Account[]): AccountGroup[] {
  return projectGroups(accounts, []);
}

export function validateProjectName(
  name: string, existingNames: readonly string[], ignoreKey?: string,
): string {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Tên project không được trống.');
  if (trimmed.length > 48) throw new Error('Project tối đa 48 ký tự.');
  const key = projectGroupKey(trimmed);
  if (key !== ignoreKey && existingNames.some((existing) => projectGroupKey(existing) === key)) {
    throw new Error('Project đã tồn tại.');
  }
  return trimmed;
}

function namedGroupNames(groups: readonly AccountGroup[]): string[] {
  return groups.flatMap((group) => (group.name === null ? [] : [group.name]));
}

function findNamedGroup(groups: readonly AccountGroup[], key: string): AccountGroup {
  const group = groups.find((item) => item.key === key && item.name !== null);
  if (!group) throw new Error('Project không còn tồn tại.');
  return group;
}

export function addProject(
  accounts: readonly Account[], registeredNames: readonly string[], name: string,
): string[] {
  const trimmed = validateProjectName(name, namedGroupNames(projectGroups(accounts, registeredNames)));
  return [...registeredNames, trimmed];
}

export function renameProject(
  accounts: readonly Account[], registeredNames: readonly string[],
  fromKey: string, newName: string,
): { accounts: Account[]; projectNames: string[] } {
  const groups = projectGroups(accounts, registeredNames);
  findNamedGroup(groups, fromKey);
  const trimmed = validateProjectName(newName, namedGroupNames(groups), fromKey);
  const nextAccounts = accounts.map((account) =>
    (projectGroupKey(account.project) === fromKey ? { ...account, project: trimmed } : account));
  const projectNames = registeredNames.some((registered) => projectGroupKey(registered) === fromKey)
    ? registeredNames.map((registered) =>
      (projectGroupKey(registered) === fromKey ? trimmed : registered))
    : [...registeredNames, trimmed];
  return { accounts: nextAccounts, projectNames };
}

export function clearProject(
  accounts: readonly Account[], registeredNames: readonly string[], key: string,
): { accounts: Account[]; projectNames: string[] } {
  findNamedGroup(projectGroups(accounts, registeredNames), key);
  const nextAccounts = accounts.map((account) => {
    if (projectGroupKey(account.project) !== key) return account;
    const copy: Account = { ...account };
    delete copy.project;
    return copy;
  });
  return {
    accounts: nextAccounts,
    projectNames: registeredNames.filter((registered) => projectGroupKey(registered) !== key),
  };
}
