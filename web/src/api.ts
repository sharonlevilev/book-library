export interface Book {
  file: string
  title: string
  format: string
}

export interface ImportStatus {
  autoEnabled: boolean
  running: boolean
  last: { at: string; imported: number; failed: number; error?: string } | null
}

async function api<T>(path: string, method = 'GET'): Promise<T> {
  const res = await fetch(`/api/${path}`, { method })
  if (!res.ok) throw new Error(`The server responded with ${res.status}`)
  return res.json()
}

export const getBooks = () => api<Book[]>('books')
export const getImportStatus = () => api<ImportStatus>('import/status')
export const requestImport = () => api<ImportStatus>('import', 'POST')
export const stopAutoImport = () => api<ImportStatus>('import/auto/stop', 'POST')
export const startAutoImport = () => api<ImportStatus>('import/auto/start', 'POST')
export const bookUrl = (file: string) => `/api/books/${encodeURIComponent(file)}`

export async function fetchBook(file: string): Promise<Response> {
  const res = await fetch(bookUrl(file))
  if (!res.ok) throw new Error(`The server responded with ${res.status}`)
  return res
}
