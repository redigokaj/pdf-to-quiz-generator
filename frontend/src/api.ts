const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

export type ParserName = 'docling' | 'liteparse'
export type Difficulty = 'easy' | 'medium' | 'hard'

export interface DocumentMeta {
  id: string
  filename: string
  parser: ParserName | 'upload'
  created_at: string
  chars: number
  duration_s: number | null
}

export interface DocumentOut extends DocumentMeta {
  markdown: string
}

export interface Question {
  question: string
  options: string[]
  answer_index: number
  explanation: string
  source_quote: string
}

export interface Quiz {
  document_id: string
  model: string
  questions: Question[]
  difficulty?: Difficulty | null
  created_at?: string | null
}

export interface Health {
  status: string
  parsers: Record<ParserName, boolean>
  groq_configured: boolean
  model: string
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  const url = `${BASE}${path}`
  try {
    res = await fetch(url, init)
  } catch {
    // Network or CORS failure: fetch hides which one.
    throw new Error(
      BASE
        ? `Cannot reach the backend at ${BASE}. Check it is running and that CORS_ORIGINS includes ${window.location.origin}.`
        : 'Cannot reach the backend.',
    )
  }
  // Vite's proxy answers 5xx with an empty body when the backend is down.
  if (!BASE && res.status >= 500 && !res.headers.get('content-type')?.includes('json')) {
    throw new Error('Cannot reach the backend through the Vite proxy. Is it running on http://localhost:8888?')
  }
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`
    try {
      const body = await res.json()
      if (body?.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)
    } catch {
      /* not JSON */
    }
    throw new Error(detail)
  }
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

export const api = {
  health: () => request<Health>('/api/health'),

  convert: (file: File, parser: ParserName, ocr: boolean) => {
    const form = new FormData()
    form.append('file', file)
    form.append('parser', parser)
    form.append('ocr', String(ocr))
    return request<DocumentOut>('/api/convert', { method: 'POST', body: form })
  },

  uploadMarkdown: (file: File) => {
    const form = new FormData()
    form.append('file', file)
    return request<DocumentOut>('/api/documents/upload', { method: 'POST', body: form })
  },

  listDocuments: () => request<DocumentMeta[]>('/api/documents'),
  getDocument: (id: string) => request<DocumentOut>(`/api/documents/${id}`),
  deleteDocument: (id: string) => request<void>(`/api/documents/${id}`, { method: 'DELETE' }),
  markdownUrl: (id: string) => `${BASE}/api/documents/${id}/markdown`,

  /** The latest saved quiz for a document, or null if none has been generated yet. */
  getLatestQuiz: async (documentId: string): Promise<Quiz | null> => {
    try {
      const res = await fetch(`${BASE}/api/documents/${documentId}/quiz`)
      if (!res.ok) return null
      return (await res.json()) as Quiz
    } catch {
      return null
    }
  },

  generateQuiz: (documentId: string, numQuestions: number, difficulty: Difficulty) =>
    request<Quiz>('/api/quiz', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ document_id: documentId, num_questions: numQuestions, difficulty }),
    }),
}
