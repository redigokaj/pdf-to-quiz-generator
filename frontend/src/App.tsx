import { useCallback, useEffect, useState } from 'react'
import { api, type DocumentMeta, type DocumentOut, type Health, type Quiz } from './api'
import DocumentList from './components/DocumentList'
import MarkdownPanel from './components/MarkdownPanel'
import QuizSetup from './components/QuizSetup'
import QuizView from './components/QuizView'
import UploadPanel from './components/UploadPanel'

export default function App() {
  const [health, setHealth] = useState<Health | null>(null)
  const [backendError, setBackendError] = useState<string | null>(null)
  const [docs, setDocs] = useState<DocumentMeta[]>([])
  const [doc, setDoc] = useState<DocumentOut | null>(null)
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const [latestQuiz, setLatestQuiz] = useState<Quiz | null>(null)
  const [quizRun, setQuizRun] = useState(0)

  const refreshDocs = useCallback(() => {
    api.listDocuments().then(setDocs).catch(() => {})
  }, [])

  useEffect(() => {
    api
      .health()
      .then(setHealth)
      .catch((e) => setBackendError(e.message))
    refreshDocs()
  }, [refreshDocs])

  function openDoc(d: DocumentOut | null) {
    setDoc(d)
    setQuiz(null)
    setLatestQuiz(null)
  }

  // Load the saved quiz for the open document so it can be reopened without calling the LLM again.
  const docId = doc?.id
  useEffect(() => {
    if (!docId) return
    let cancelled = false
    api.getLatestQuiz(docId).then((q) => {
      if (!cancelled) setLatestQuiz((cur) => cur ?? q)
    })
    return () => {
      cancelled = true
    }
  }, [docId])

  function showQuiz(q: Quiz) {
    setQuiz(q)
    setQuizRun((n) => n + 1)
  }

  async function openById(id: string) {
    try {
      openDoc(await api.getDocument(id))
    } catch (e) {
      alert((e as Error).message)
    }
  }

  async function deleteDoc(id: string) {
    if (!confirm('Delete this document?')) return
    await api.deleteDocument(id).catch(() => {})
    if (doc?.id === id) openDoc(null)
    refreshDocs()
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <button onClick={() => openDoc(null)} className="text-left">
            <h1 className="text-xl font-bold text-slate-900">PDF → Quiz</h1>
            <p className="text-xs text-slate-500">Convert lectures and papers to Markdown, then quiz yourself</p>
          </button>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[1fr_260px]">
        <div className="min-w-0 space-y-6">
          {backendError && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{backendError}</p>}

          {!doc && (
            <UploadPanel
              health={health}
              onConverted={(d) => {
                openDoc(d)
                refreshDocs()
              }}
            />
          )}

          {doc && !quiz && (
            <>
              <MarkdownPanel doc={doc} />
              <QuizSetup
                documentId={doc.id}
                health={health}
                latestQuiz={latestQuiz}
                onOpenLatest={() => latestQuiz && showQuiz(latestQuiz)}
                onQuiz={(q) => {
                  setLatestQuiz(q)
                  showQuiz(q)
                }}
              />
            </>
          )}

          {doc && quiz && <QuizView key={quizRun} quiz={quiz} title={doc.filename} onReset={() => setQuiz(null)} />}
        </div>

        <div className="space-y-4">
          {doc && (
            <button
              onClick={() => openDoc(null)}
              className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
            >
              + New document
            </button>
          )}
          <DocumentList docs={docs} activeId={doc?.id ?? null} onOpen={openById} onDelete={deleteDoc} />
        </div>
      </main>
    </div>
  )
}
