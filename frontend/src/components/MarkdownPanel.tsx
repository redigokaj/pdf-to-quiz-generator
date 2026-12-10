import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { api, type DocumentOut } from '../api'

export default function MarkdownPanel({ doc }: { doc: DocumentOut }) {
  const [view, setView] = useState<'rendered' | 'raw'>('rendered')

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold text-slate-900">{doc.filename}</h2>
          <p className="text-xs text-slate-500">
            {doc.parser === 'upload' ? 'Uploaded Markdown' : `Converted with ${doc.parser === 'docling' ? 'Docling' : 'LiteParse'}`}
            {doc.duration_s != null && ` in ${doc.duration_s}s`} · {doc.chars.toLocaleString()} characters
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg bg-slate-100 p-1 text-sm">
            {(['rendered', 'raw'] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`rounded-md px-3 py-1 capitalize ${view === v ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'}`}
              >
                {v}
              </button>
            ))}
          </div>
          <a
            href={api.markdownUrl(doc.id)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Download .md
          </a>
        </div>
      </header>
      <div className="max-h-[60vh] overflow-auto px-6 py-4">
        {view === 'rendered' ? (
          <article className="prose prose-slate prose-sm max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{doc.markdown}</ReactMarkdown>
          </article>
        ) : (
          <pre className="whitespace-pre-wrap break-words font-mono text-xs text-slate-700">{doc.markdown}</pre>
        )}
      </div>
    </section>
  )
}
