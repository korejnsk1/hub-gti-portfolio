import { OS_STATUS_LABEL } from "../../../lib/osConstants";

// OS ativa do chamado em uma linha discreta (ponto na cor do tipo + "Tipo · situação"),
// no lugar da etiqueta em pílula dupla — a informação é a mesma, com muito menos peso.

export default function OsLine({ activeWorkOrder: os }) {
  if (!os) return null;
  const color = os.tipo?.color || "#6366f1";
  return (
    <p className="flex items-center gap-1.5 truncate text-[11px] text-slate-500 dark:text-gray-400" title={`OS ${os.osNumber}`}>
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      <span className="truncate">
        {os.tipo?.name || "OS"} · {OS_STATUS_LABEL[os.status] || os.status}
      </span>
    </p>
  );
}
