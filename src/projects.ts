export const PROJECTS_STORAGE_KEY = '2fa-local.projects.v1';

export function normalizeProjectNames(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const names: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const name = value.trim().slice(0, 48);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

export function loadProjectNames(storage: Pick<Storage, 'getItem'>): string[] {
  let raw: string | null;
  try {
    raw = storage.getItem(PROJECTS_STORAGE_KEY);
  } catch {
    return [];
  }
  if (raw === null) return [];
  try {
    return normalizeProjectNames(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveProjectNames(storage: Pick<Storage, 'setItem'>, names: readonly string[]): void {
  try {
    storage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(normalizeProjectNames(names)));
  } catch {
    throw new Error('Không thể lưu danh sách project. Hãy kiểm tra quyền lưu và dung lượng trình duyệt.');
  }
}

export function mergeProjectNames(existing: readonly string[], incoming: readonly string[]): string[] {
  return normalizeProjectNames([...existing, ...incoming]);
}
