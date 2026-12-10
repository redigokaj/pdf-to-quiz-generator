import type { DocumentMeta } from '../api'

interface Props {
  docs: DocumentMeta[]
  activeId: string | null
  onOpen: (id: string) => void
  onDelete: (id: string) => void
}

export default function DocumentList({ docs, activeId, onOpen, onDelete }: Props) {
  return (
    <aside className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="px-2 text-sm font-semibold text-slate-900">Saved documents</h2>
      {docs.length === 0 ? (
        <p className="px-2 py-3 text-sm text-slate-500">Converted documents will appear here.</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {docs.map((d) => (
            <li key={d.id} className="group flex items-center">
              <button
                onClick={() => onOpen(d.id)}
                className={`min-w-0 flex-1 rounded-lg px-2 py-1.5 text-left ${activeId === d.id ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}
              >
                <p className="truncate text-sm text-slate-800">{d.filename}</p>
                <p className="text-xs text-slate-500">
                  {d.parser} · {new Date(d.created_at).toLocaleDateString()}
                </p>
              </button>
              <button
                onClick={() => onDelete(d.id)}
                title="Delete"
                className="ml-1 rounded px-2 py-1 text-slate-400 hover:bg-red-50 hover:text-red-600 sm:opacity-0 sm:group-hover:opacity-100"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}
