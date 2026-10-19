import { useRef, useState } from "react";
import { Download, FileText, Paperclip, Trash2, Upload, ZoomIn } from "lucide-react";
import { Spinner } from "../../components/ui";
import SectionCard from "../../components/kit/SectionCard";
import { fmtDateTime, formatBytes } from "./sectorUtils";

// Arquivos do pedido: o que quem pediu anexou (por campo do formulário), complementos e a arte
// entregue pela equipe. Imagens viram miniaturas (mesmo desenho das imagens da OS); o resto, lista.

const url = (code, reqId, fileId) => `/api/sectors/${code}/requests/${reqId}/files/${fileId}`;

export default function RequestFiles({ code, req, labels, canUpload, uploadLabel, canRemove, onUpload, onRemove, onOpen }) {
  const input = useRef(null);
  const [uploading, setUploading] = useState(false);

  async function pick(list) {
    if (!list.length) return;
    setUploading(true);
    try { await onUpload(list); } finally { setUploading(false); }
  }

  const groups = req.files.reduce((acc, f) => { (acc[f.kind] ??= []).push(f); return acc; }, {});
  const order = ["ENTREGA", ...Object.keys(groups).filter((k) => k !== "ENTREGA")].filter((k) => groups[k]);

  return (
    <SectionCard
      icon={Paperclip} title="Arquivos" count={req.files.length}
      action={canUpload && (
        <>
          <button type="button" disabled={uploading} onClick={() => input.current?.click()} className={`flex items-center gap-1 text-xs transition ${uploading ? "pointer-events-none text-slate-300 dark:text-gray-600" : "text-brand-600 hover:underline dark:text-brand-400"}`}>
            {uploading ? <Spinner className="h-3.5 w-3.5" /> : <Upload size={12} />} {uploading ? "Enviando..." : uploadLabel}
          </button>
          <input ref={input} type="file" multiple className="sr-only" aria-label={uploadLabel} onChange={(e) => { pick([...e.target.files]); e.target.value = ""; }} />
        </>
      )}
    >
      {req.files.length === 0 && <p className="text-sm text-slate-400 dark:text-gray-500">Nenhum arquivo anexado.</p>}
      {order.map((kind) => {
        const files = groups[kind];
        const images = files.filter((f) => f.mime.startsWith("image/") && f.inline);
        const docs = files.filter((f) => !images.includes(f));
        return (
          <div key={kind} className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-gray-500">{labels(kind)}</h3>
            {images.length > 0 && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {images.map((f) => (
                  <div key={f.id} className="group relative aspect-video overflow-hidden rounded-lg bg-slate-100 dark:bg-gray-800">
                    <img src={url(code, req.id, f.id)} alt={f.originalName} loading="lazy" onClick={() => onOpen({ url: url(code, req.id, f.id), originalName: f.originalName, size: f.size })} className="h-full w-full cursor-pointer object-cover transition group-hover:brightness-90" />
                    <div className="absolute inset-0 flex items-center justify-center gap-2 opacity-0 transition group-hover:opacity-100">
                      <button type="button" onClick={() => onOpen({ url: url(code, req.id, f.id), originalName: f.originalName, size: f.size })} aria-label="Ampliar imagem" className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white transition hover:bg-black/80"><ZoomIn size={13} /></button>
                      <a href={url(code, req.id, f.id)} download={f.originalName} aria-label="Baixar" className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white transition hover:bg-black/80"><Download size={13} /></a>
                      {canRemove && <button type="button" onClick={() => onRemove(f)} aria-label="Remover arquivo" className="flex h-7 w-7 items-center justify-center rounded-full bg-red-600/80 text-white transition hover:bg-red-600"><Trash2 size={13} /></button>}
                    </div>
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/50 to-transparent px-1.5 py-1"><p className="truncate text-[10px] text-white/80">{f.originalName}</p></div>
                  </div>
                ))}
              </div>
            )}
            {docs.length > 0 && (
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 dark:divide-gray-700/60 dark:border-gray-700">
                {docs.map((f) => (
                  <li key={f.id} className="flex items-center gap-3 px-3 py-2">
                    <FileText size={16} className="shrink-0 text-slate-400" />
                    <div className="min-w-0 flex-1">
                      <a href={url(code, req.id, f.id)} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-medium text-slate-700 hover:underline dark:text-gray-200">{f.originalName}</a>
                      <span className="text-xs text-slate-400">{formatBytes(f.size)} · {fmtDateTime(f.createdAt)}</span>
                    </div>
                    <a href={url(code, req.id, f.id)} download={f.originalName} className="text-slate-400 transition hover:text-brand-600" title="Baixar"><Download size={15} /></a>
                    {canRemove && <button type="button" onClick={() => onRemove(f)} className="text-slate-400 transition hover:text-red-500" title="Remover"><Trash2 size={14} /></button>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </SectionCard>
  );
}
