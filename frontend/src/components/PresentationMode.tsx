import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import type { Question } from '../api'

const LETTERS = ['A', 'B', 'C', 'D']

interface Props {
  questions: Question[]
  title?: string
  onExit: () => void
}

/**
 * Full-screen presenter view.
 * Space: reveal the answer, then press again for the next question.
 * ← / →: previous / next question. Esc: exit.
 */
export default function PresentationMode({ questions, title, onExit }: Props) {
  const total = questions.length
  const [index, setIndex] = useState(0) // index === total is the end slide
  const [revealed, setRevealed] = useState<boolean[]>(() => questions.map(() => false))
  const rootRef = useRef<HTMLDivElement>(null)

  const atEnd = index >= total
  const isRevealed = !atEnd && revealed[index]

  const next = useCallback(() => setIndex((i) => Math.min(i + 1, total)), [total])
  const prev = useCallback(() => setIndex((i) => Math.max(i - 1, 0)), [])

  const advance = useCallback(() => {
    if (atEnd) return
    if (!revealed[index]) setRevealed((r) => r.map((v, i) => (i === index ? true : v)))
    else next()
  }, [atEnd, revealed, index, next])

  const restart = useCallback(() => {
    setRevealed(questions.map(() => false))
    setIndex(0)
  }, [questions])

  // Keep the latest onExit in a ref so the full-screen effect runs only once.
  const onExitRef = useRef(onExit)
  useEffect(() => {
    onExitRef.current = onExit
  }, [onExit])

  const exit = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    onExitRef.current()
  }, [])

  // Enter browser full screen; leaving it (e.g. Esc) closes presentation mode.
  useEffect(() => {
    rootRef.current?.requestFullscreen?.().catch(() => {
      /* not allowed or unsupported: the fixed overlay still fills the window */
    })
    const onChange = () => {
      if (!document.fullscreenElement) onExitRef.current()
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault() // don't scroll or click a focused button
        advance()
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault()
        next()
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        prev()
      } else if (e.key === 'Escape') {
        exit()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [advance, next, prev, exit])

  // Keep clicked buttons from taking focus, so Space never re-triggers them.
  const noFocus = (e: MouseEvent) => e.preventDefault()

  const q = atEnd ? null : questions[index]

  return (
    <div ref={rootRef} className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-slate-100 select-none">
      {/* Progress */}
      <div className="h-1.5 w-full bg-slate-800">
        <div className="h-full bg-indigo-500 transition-all duration-300" style={{ width: `${(Math.min(index + (isRevealed ? 1 : 0.5), total) / total) * 100}%` }} />
      </div>

      <header className="flex items-center justify-between gap-4 px-6 py-4 text-sm text-slate-400 md:px-10">
        <span className="truncate">{title}</span>
        <div className="flex shrink-0 items-center gap-4">
          <span className="tabular-nums">{atEnd ? 'Done' : `Question ${index + 1} / ${total}`}</span>
          <button
            onMouseDown={noFocus}
            onClick={exit}
            title="Exit (Esc)"
            className="rounded-lg px-3 py-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            ✕ Exit
          </button>
        </div>
      </header>

      <main className="relative flex min-h-0 flex-1 items-center">
        <NavArrow dir="prev" disabled={index === 0} onClick={prev} onMouseDown={noFocus} />

        <div className="mx-auto w-full max-w-6xl overflow-y-auto px-20 py-6 md:px-28">
          {q ? (
            <div key={index} className="animate-[fadeIn_.25s_ease-out]">
              <h2 className="text-balance text-3xl leading-tight font-semibold md:text-5xl">{q.question}</h2>

              <div className="mt-10 grid gap-4 md:grid-cols-2">
                {q.options.map((opt, oi) => {
                  const correct = oi === q.answer_index
                  const style = !isRevealed
                    ? 'border-slate-700 bg-slate-900'
                    : correct
                      ? 'border-emerald-400 bg-emerald-500/15 scale-[1.02] shadow-lg shadow-emerald-500/10'
                      : 'border-slate-800 bg-slate-900/50 opacity-40'
                  return (
                    <div key={oi} className={`flex items-start gap-4 rounded-2xl border-2 px-6 py-5 transition-all duration-300 ${style}`}>
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg font-bold ${
                          isRevealed && correct ? 'bg-emerald-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {LETTERS[oi]}
                      </span>
                      <span className="pt-1 text-xl md:text-2xl">{opt}</span>
                    </div>
                  )
                })}
              </div>

              <div className={`mt-8 transition-opacity duration-300 ${isRevealed ? 'opacity-100' : 'opacity-0'}`} aria-hidden={!isRevealed}>
                {isRevealed && (q.explanation || q.source_quote) && (
                  <div className="rounded-2xl bg-slate-900 px-6 py-5 text-lg text-slate-300">
                    {q.explanation && <p>{q.explanation}</p>}
                    {q.source_quote && <blockquote className="mt-3 border-l-2 border-slate-600 pl-4 italic text-slate-400">“{q.source_quote}”</blockquote>}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="text-center">
              <h2 className="text-5xl font-semibold">That's all!</h2>
              <p className="mt-4 text-xl text-slate-400">{total} questions</p>
              <div className="mt-10 flex justify-center gap-4">
                <button onMouseDown={noFocus} onClick={restart} className="rounded-xl bg-indigo-600 px-6 py-3 text-lg font-medium hover:bg-indigo-500">
                  Start over
                </button>
                <button onMouseDown={noFocus} onClick={exit} className="rounded-xl border border-slate-700 px-6 py-3 text-lg hover:bg-slate-800">
                  Exit
                </button>
              </div>
            </div>
          )}
        </div>

        <NavArrow dir="next" disabled={atEnd} onClick={next} onMouseDown={noFocus} />
      </main>

      <footer className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 px-6 py-5 text-sm text-slate-500">
        {!atEnd && (
          <button
            onMouseDown={noFocus}
            onClick={advance}
            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-base font-medium text-white hover:bg-indigo-500"
          >
            {isRevealed ? (index === total - 1 ? 'Finish' : 'Next question') : 'Reveal answer'}
            <kbd className="ml-3 rounded bg-indigo-800/70 px-1.5 py-0.5 text-xs">Space</kbd>
          </button>
        )}
        <span className="hidden md:inline">
          <kbd className="rounded bg-slate-800 px-1.5 py-0.5">←</kbd> <kbd className="rounded bg-slate-800 px-1.5 py-0.5">→</kbd> navigate ·{' '}
          <kbd className="rounded bg-slate-800 px-1.5 py-0.5">Esc</kbd> exit
        </span>
      </footer>
    </div>
  )
}

function NavArrow({
  dir,
  disabled,
  onClick,
  onMouseDown,
}: {
  dir: 'prev' | 'next'
  disabled: boolean
  onClick: () => void
  onMouseDown: (e: MouseEvent) => void
}) {
  return (
    <button
      onClick={onClick}
      onMouseDown={onMouseDown}
      disabled={disabled}
      aria-label={dir === 'prev' ? 'Previous question' : 'Next question'}
      title={dir === 'prev' ? 'Previous (←)' : 'Next (→)'}
      className={`absolute top-1/2 ${dir === 'prev' ? 'left-3 md:left-6' : 'right-3 md:right-6'} flex h-14 w-14 -translate-y-1/2 items-center justify-center rounded-full bg-slate-800/80 text-3xl text-slate-200 transition hover:bg-slate-700 disabled:pointer-events-none disabled:opacity-20`}
    >
      {dir === 'prev' ? '‹' : '›'}
    </button>
  )
}
