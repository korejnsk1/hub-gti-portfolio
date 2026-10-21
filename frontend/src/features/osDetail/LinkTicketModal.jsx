import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { StatusBadge, Spinner } from "../../components/ui";
import { Link2 } from "lucide-react";
import backdropClose from "../../lib/backdropClose";

// ── Link ticket modal ─────────────────────────────────────────────────────────
export default function LinkTicketModal({ onLink, onClose }) {
  const [q, setQ]               = useState("");
  const [results, setResults]   = useState([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    async function search() {
      if (!q.trim()) { setResults([]); return; }
      setSearching(true);
      try {
        const res = await api.get("/tickets", { params: { limit: 20 } });
        const lower = q.toLowerCase();
        setResults(res.data.tickets.filter((t) =>
          t.ticketNumber.toLowerCase().includes(lower) ||
          t.requesterName.toLowerCase().includes(lower)
        ));
      } finally { setSearching(false); }
    }
    const t = setTimeout(search, 400);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      {...backdropClose(onClose)}
    >
      <div className="card w-full max-w-md p-6 space-y-3">
        <h3 className="font-semibold text-slate-900 dark:text-gray-100 flex items-center gap-2">
          <Link2 size={16} className="text-brand-600" /> Vincular chamado
        </h3>
        <input
          type="text" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por protocolo ou nome..."
          className="field-input" autoFocus
        />
        {searching && <div className="flex justify-center py-4"><Spinner className="h-5 w-5" /></div>}
        {results.length > 0 && (
          <div className="divide-y divide-slate-100 dark:divide-gray-700/60 max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-gray-700">
            {results.map((t) => (
              <button
                key={t.id} onClick={() => onLink(t.id)}
                className="w-full text-left px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-gray-800 transition"
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-slate-400">{t.ticketNumber}</span>
                  <StatusBadge status={t.status} />
                </div>
                <div className="text-sm text-slate-700 dark:text-gray-300">{t.requesterName}</div>
                <div className="text-xs text-slate-400">{t.department}</div>
              </button>
            ))}
          </div>
        )}
        <div className="flex justify-end">
          <button onClick={onClose} className="btn-secondary text-sm py-2 px-4">Fechar</button>
        </div>
      </div>
    </div>
  );
}
