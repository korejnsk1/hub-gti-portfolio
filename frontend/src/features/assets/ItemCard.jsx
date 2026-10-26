import { useState } from "react";
import { Link } from "react-router-dom";
import { Flag, MapPin, Monitor } from "lucide-react";
import SelectCheck from "../selection/SelectCheck";
import { useSelection } from "../selection/SelectionContext";
import { STATUS_LABEL } from "./constants";

// Cartão de item em quadrado (o modelo de sempre do Parqueamento): foto grande, tombo, status,
// nome, onde está e os alertas das OS em andamento. Com o modo de seleção ligado (admin) aparece a
// caixa no canto e o clique marca em vez de abrir o item.

const STATUS_STYLE = {
  ATIVO: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  INATIVO: "bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400",
  MANUTENCAO: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  RECOLHIDO: "bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400",
};

export default function ItemCard({ asset, showCatalog }) {
  const sel = useSelection();
  const picked = sel.has(asset.id);
  const place = asset.setor || asset.responsavel;
  // Foto que não carrega (arquivo ausente no servidor) cai no ícone, sem o "imagem quebrada" do navegador
  const [failedUrl, setFailedUrl] = useState(null);
  const showPhoto = asset.photoUrl && failedUrl !== asset.photoUrl;

  return (
    <Link
      to={`/painel/ativos/${asset.id}`}
      onClick={(e) => { sel.handleClick(e, asset.id); }}
      className={`card group relative flex flex-col gap-2 p-3 transition hover:border-brand-300 hover:shadow-sm dark:hover:border-brand-700 ${picked ? "!border-brand-500 ring-2 ring-brand-500" : ""}`}
    >
      <SelectCheck id={asset.id} label={`Selecionar ${asset.tombo || asset.hostname || "item"}`} />
      <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg bg-slate-100 dark:bg-gray-800">
        {showPhoto ? (
          <img src={asset.photoUrl} alt="" onError={() => setFailedUrl(asset.photoUrl)} className="h-full w-full object-cover" />
        ) : (
          <Monitor size={28} className="text-slate-300 dark:text-gray-600" />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {asset.tombo && <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-gray-400">{asset.tombo}</span>}
        <span className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium ${STATUS_STYLE[asset.status]}`}>{STATUS_LABEL[asset.status] ?? asset.status}</span>
      </div>
      <div className="truncate text-sm font-medium text-slate-800 transition group-hover:text-brand-600 dark:text-gray-100 dark:group-hover:text-brand-400">
        {asset.hostname || asset.tombo || "Sem identificação"}
      </div>
      {showCatalog && asset.subcategory && (
        <div className="truncate text-[11px] text-slate-400 dark:text-gray-500">{asset.subcategory.category?.name} · {asset.subcategory.name}</div>
      )}
      {place && (
        <div className="flex items-center gap-1 truncate text-[11px] text-slate-400 dark:text-gray-500"><MapPin size={9} className="shrink-0" /> {place}</div>
      )}
      {asset.flags?.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {asset.flags.map((f) => (
            <span key={f.id} className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium" style={{ backgroundColor: `${f.color ?? "#f59e0b"}1f`, color: f.color ?? "#f59e0b", boxShadow: `inset 0 0 0 1px ${f.color ?? "#f59e0b"}55` }}>
              <Flag size={9} className="shrink-0" /> {f.label}
            </span>
          ))}
        </div>
      )}
    </Link>
  );
}
