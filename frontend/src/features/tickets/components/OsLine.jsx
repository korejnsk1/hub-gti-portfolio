import { OS_STATUS_LABEL, shortOsNumber, shortOsTipoName } from "../../../lib/osConstants";
import OsProgress from "./OsProgress";

// OS do chamado: um balão na cor do tipo da OS (mesmo desenho das flags de pausa/manutenção), na largura
// toda do cartão, com o número curto à esquerda (OS-20261023-0005 → 261023-5) e "Tipo · situação" — tipo
// com nome curto (Recolhimento de Equipamento → Recolhimento). Logo abaixo, na mesma largura, a barra das
// etapas Recolhimento → Manutenção → Entrega. Sem OS em andamento, o balão mostra a etapa mais recente.
// `progress` troca a barra estática por outra (ex.: a clicável da visualização rápida).

export const shownOs = (activeWorkOrder, osSteps) => activeWorkOrder
  ?? (osSteps ?? []).filter((s) => s.id).sort((a, b) => b.id - a.id)[0]
  ?? null;

export default function OsLine({ activeWorkOrder, osSteps = null, progress }) {
  const os = shownOs(activeWorkOrder, osSteps);
  if (!os) return null;
  const color = os.tipo?.color || "#6366f1";
  const status = OS_STATUS_LABEL[os.status] || os.status;
  const bar = progress ?? (osSteps ? <OsProgress steps={osSteps} /> : null);
  return (
    <div className="flex w-full min-w-0 flex-col gap-1 text-[11px]" title={`${os.osNumber} · ${os.tipo?.name || "OS"} · ${status}`}>
      <span
        className="flex w-full min-w-0 items-center gap-1.5 rounded-full px-2 py-0.5 font-medium leading-4"
        style={{ backgroundColor: `${color}1f`, color, boxShadow: `inset 0 0 0 1px ${color}55` }}
      >
        {os.osNumber && (
          <>
            <span className="shrink-0 font-mono opacity-80">{shortOsNumber(os.osNumber)}</span>
            <span className="h-3 w-px shrink-0 opacity-40" style={{ backgroundColor: color }} />
          </>
        )}
        <span className="truncate">{shortOsTipoName(os.tipo?.name) || "OS"} · {status}</span>
      </span>
      {bar}
    </div>
  );
}
