// Access tokens for password-protected projects, kept in this browser only.
const KEY = 'roadmap-project-access'

type Entry = { token: string; expiresAt: number }

function read(): Record<string, Entry> {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '{}')
    const now = Date.now()
    return Object.fromEntries(Object.entries(parsed as Record<string, Entry>).filter(([, e]) => e.expiresAt > now))
  } catch {
    return {}
  }
}

export function setProjectAccess(projectId: string, token: string, expiresInSeconds: number) {
  const all = read()
  all[projectId] = { token, expiresAt: Date.now() + expiresInSeconds * 1000 }
  localStorage.setItem(KEY, JSON.stringify(all))
}

export function clearProjectAccess(projectId: string) {
  const all = read()
  delete all[projectId]
  localStorage.setItem(KEY, JSON.stringify(all))
}

/** Value for the x-project-access request header (comma separated tokens). */
export function projectAccessHeader(): string {
  return Object.values(read())
    .map((e) => e.token)
    .join(',')
}
