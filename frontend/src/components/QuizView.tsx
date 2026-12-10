import { useState } from 'react'
import type { Quiz } from '../api'
import PresentationMode from './PresentationMode'

const LETTERS = ['A', 'B', 'C', 'D']

export default function QuizView({ quiz, title, onReset }: { quiz: Quiz; title?: string; onReset: () => void }) {
  const [presenting, setPresenting] = useState(false)
  const [answers, setAnswers] = useState<(number | null)[]>(() => quiz.questions.map(() => null))
  const [submitted, setSubmitted] = useState(false)

  const answered = answers.filter((a) => a !== null).length
  const score = quiz.questions.reduce((s, q, i) => s + (answers[i] === q.answer_index ? 1 : 0), 0)

  function choose(qi: number, oi: number) {
    if (submitted) return
    setAnswers((prev) => prev.map((a, i) => (i === qi ? oi : a)))
  }

  function retry() {
    setAnswers(quiz.questions.map(() => null))
    setSubmitted(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(quiz, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'quiz.json'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <section className="space-y-4">
      {presenting && <PresentationMode questions={quiz.questions} title={title} onExit={() => setPresenting(false)} />}
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/90 px-6 py-3 shadow-sm backdrop-blur">
        <p className="text-sm text-slate-600">
          {submitted ? (
            <span className="text-base font-semibold text-slate-900">
              Score: {score} / {quiz.questions.length} ({Math.round((score / quiz.questions.length) * 100)}%)
            </span>
          ) : (
            <>
              Answered {answered} / {quiz.questions.length}
            </>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setPresenting(true)}
            title="Full-screen presenter view"
            className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-100"
          >
            ▶ Present
          </button>
          <button onClick={exportJson} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
            Export JSON
          </button>
          <button onClick={onReset} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
            New quiz
          </button>
          {submitted ? (
            <button onClick={retry} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500">
              Retry
            </button>
          ) : (
            <button
              onClick={() => setSubmitted(true)}
              disabled={answered === 0}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              Check answers
            </button>
          )}
        </div>
      </div>

      <ol className="space-y-4">
        {quiz.questions.map((q, qi) => {
          const picked = answers[qi]
          const correct = picked === q.answer_index
          return (
            <li key={qi} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <p className="font-medium text-slate-900">
                <span className="mr-2 text-slate-400">{qi + 1}.</span>
                {q.question}
              </p>
              <div className="mt-4 grid gap-2">
                {q.options.map((opt, oi) => {
                  let style = 'border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40'
                  if (!submitted && picked === oi) style = 'border-indigo-500 bg-indigo-50'
                  if (submitted) {
                    if (oi === q.answer_index) style = 'border-emerald-500 bg-emerald-50'
                    else if (picked === oi) style = 'border-red-400 bg-red-50'
                    else style = 'border-slate-200 opacity-70'
                  }
                  return (
                    <button
                      key={oi}
                      onClick={() => choose(qi, oi)}
                      disabled={submitted}
                      className={`flex items-start gap-3 rounded-xl border px-4 py-2.5 text-left text-sm text-slate-800 transition ${style}`}
                    >
                      <span className="mt-px font-semibold text-slate-500">{LETTERS[oi]}</span>
                      <span>{opt}</span>
                    </button>
                  )
                })}
              </div>
              {submitted && (
                <div className={`mt-4 rounded-xl px-4 py-3 text-sm ${correct ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`}>
                  <p className="font-medium">
                    {picked === null ? 'Not answered.' : correct ? 'Correct.' : 'Incorrect.'} Answer: {LETTERS[q.answer_index]}
                  </p>
                  {q.explanation && <p className="mt-1">{q.explanation}</p>}
                  {q.source_quote && (
                    <blockquote className="mt-2 border-l-2 border-current/30 pl-3 italic opacity-80">“{q.source_quote}”</blockquote>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
