import { useState } from 'react'
import { api, type Difficulty, type Health, type Quiz } from '../api'
import { Spinner } from './UploadPanel'

interface Props {
  documentId: string
  health: Health | null
  latestQuiz: Quiz | null
  onOpenLatest: () => void
  onQuiz: (quiz: Quiz) => void
}

export default function QuizSetup({ documentId, health, latestQuiz, onOpenLatest, onQuiz }: Props) {
  const [count, setCount] = useState(10)
  const [difficulty, setDifficulty] = useState<Difficulty>('medium')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function generate() {
    setBusy(true)
    setError(null)
    try {
      onQuiz(await api.generateQuiz(documentId, count, difficulty))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-slate-900">2. Generate a quiz</h2>
      <p className="mt-1 text-sm text-slate-500">
        Multiple-choice questions with 4 options each, answerable from the document
        {health?.model && (
          <>
            {' '}· model <code className="rounded bg-slate-100 px-1">{health.model}</code>
          </>
        )}
      </p>
      {health && !health.groq_configured && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          GROQ_API_KEY is not set on the backend. Add it to <code>backend/.env</code> and restart the server.
        </p>
      )}

      {latestQuiz && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3">
          <p className="text-sm text-indigo-900">
            Latest quiz: <span className="font-medium">{latestQuiz.questions.length} questions</span>
            {latestQuiz.difficulty && <span className="capitalize"> · {latestQuiz.difficulty}</span>}
            {latestQuiz.created_at && <> · {new Date(latestQuiz.created_at).toLocaleString()}</>}
          </p>
          <button
            onClick={onOpenLatest}
            className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-indigo-700 shadow-sm ring-1 ring-indigo-200 hover:bg-indigo-100"
          >
            Open latest quiz
          </button>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-end gap-6">
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Questions: {count}</span>
          <input
            type="range"
            min={1}
            max={30}
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
            className="mt-2 block w-48 accent-indigo-600"
          />
        </label>
        <div>
          <span className="text-sm font-medium text-slate-700">Difficulty</span>
          <div className="mt-2 flex rounded-lg bg-slate-100 p-1 text-sm">
            {(['easy', 'medium', 'hard'] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDifficulty(d)}
                className={`rounded-md px-3 py-1 capitalize ${difficulty === d ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
        <button
          onClick={generate}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
        >
          {busy && <Spinner />}
          {busy ? 'Generating…' : latestQuiz ? 'Generate new quiz' : 'Generate quiz'}
        </button>
      </div>
      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </section>
  )
}
