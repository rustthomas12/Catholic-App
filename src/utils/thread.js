// Chats load the newest messages first, older ones on request
export const OLDER_PAGE = 100

// A fresh copy of the newest messages, keeping any older ones already loaded
export function mergeThread(prev, fresh) {
  if (!fresh.length) return fresh
  const from = new Date(fresh[0].created_at)
  return [...prev.filter(m => new Date(m.created_at) < from), ...fresh]
}
