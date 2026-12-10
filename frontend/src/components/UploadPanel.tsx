import { useRef, useState } from 'react'
import { api, type DocumentOut, type Health, type ParserName } from '../api'

const PARSERS: { id: ParserName; name: string; blurb: string }[] = [
  {
    id: 'liteparse',
    name: 'LiteParse',
    blurb: 'Fast and lightweight. Rebuilds Markdown from the page layout. Good for clean, text-based PDFs.',
  },
  {
    id: 'docling',
    name: 'Docling',
    blurb: 'Layout and table models. Slower, especially the first run while models load, but more accurate on papers with tables.',
  },
]

interface Props {
  health: Health | null
  onConverted: (doc: DocumentOut) => void
}

export default function UploadPanel({ health, onConverted }: Props) {
  const [file, setFile] = useState<File | null>(null)
  const [parser, setParser] = useState<ParserName>('liteparse')
  const [ocr, setOcr] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const isMarkdown = !!file && /\.(md|markdown)$/i.test(file.name)

  function pick(f: File | undefined | null) {
    if (!f) return
    setError(null)
    if (!/\.(pdf|md|markdown)$/i.test(f.name)) {
      setError('Choose a PDF, or a Markdown file you exported earlier.')
      return
    }
    setFile(f)
  }

  async function submit() {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const doc = isMarkdown ? await api.uploadMarkdown(file) : await api.convert(file, parser, ocr)
      onConverted(doc)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-slate-900">1. Convert a PDF to Markdown</h2>
      <p className="mt-1 text-sm text-slate-500">Upload a lecture PDF or a paper. You can also upload a .md file to skip conversion.</p>

      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          pick(e.dataTransfer.files[0])
        }}
        className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
          dragging ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 hover:border-indigo-400 hover:bg-slate-50'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.md,.markdown,application/pdf,text/markdown"
          className="hidden"
          onChange={(e) => pick(e.target.files?.[0])}
        />
        {file ? (
          <>
            <p className="font-medium text-slate-800">{file.name}</p>
            <p className="text-xs text-slate-500">{(file.size / 1024 / 1024).toFixed(2)} MB · click to change</p>
          </>
        ) : (
          <>
            <p className="font-medium text-slate-700">Drop a PDF here or click to browse</p>
            <p className="text-xs text-slate-500">.pdf, .md</p>
          </>
        )}
      </div>

      {!isMarkdown && (
        <fieldset className="mt-5">
          <legend className="text-sm font-medium text-slate-700">Parser</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {PARSERS.map((p) => {
              const unavailable = health && !health.parsers[p.id]
              return (
                <label
                  key={p.id}
                  className={`relative flex cursor-pointer flex-col rounded-xl border p-4 transition ${
                    parser === p.id ? 'border-indigo-500 ring-2 ring-indigo-200' : 'border-slate-200 hover:border-slate-300'
                  } ${unavailable ? 'opacity-50' : ''}`}
                >
                  <input
                    type="radio"
                    name="parser"
                    value={p.id}
                    checked={parser === p.id}
                    disabled={!!unavailable}
                    onChange={() => setParser(p.id)}
                    className="sr-only"
                  />
                  <span className="font-medium text-slate-900">
                    {p.name}
                    {unavailable && <span className="ml-2 text-xs text-red-600">not installed</span>}
                  </span>
                  <span className="mt-1 text-xs text-slate-500">{p.blurb}</span>
                </label>
              )
            })}
          </div>
          {parser === 'liteparse' && (
            <label className="mt-3 flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={ocr} onChange={(e) => setOcr(e.target.checked)} className="rounded" />
              Enable OCR (for scanned PDFs; slower)
            </label>
          )}
        </fieldset>
      )}

      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <button
        onClick={submit}
        disabled={!file || busy}
        className="mt-5 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy && <Spinner />}
        {busy ? (isMarkdown ? 'Uploading…' : `Converting with ${parser === 'docling' ? 'Docling' : 'LiteParse'}…`) : isMarkdown ? 'Use this Markdown' : 'Convert to Markdown'}
      </button>
    </section>
  )
}

export function Spinner() {
  return <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
}
