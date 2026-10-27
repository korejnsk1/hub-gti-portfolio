import { useMemo, useState } from "react";
import { ChevronDown, ClipboardList } from "lucide-react";
import Avatar from "../../../components/kit/Avatar";
import KanbanBoard from "../../../components/kit/KanbanBoard";
import { tipoTint } from "../utils";

// Quadro agrupado em raias (como as swimlanes do Jira): uma faixa por tipo de OS ou por
// técnico, cada uma com as mesmas colunas de status e recolhível. Uma OS com vários técnicos
// aparece na raia do primeiro. Raias maiores primeiro; "sem técnico" por último. Arrastar (`dnd`) muda
// o status dentro da raia; trocar de raia (técnico/tipo) continua pela tela da OS.

function laneOf(os, groupBy) {
  if (groupBy === "tipo") {
    return { key: `t${os.tipo?.id ?? "none"}`, label: os.tipo?.name ?? "Sem tipo", tipo: os.tipo };
  }
  const first = os.tecnicos?.[0];
  return first ? { key: `u${first.id}`, label: first.name, person: first.name, personId: first.id } : { key: "none", label: "Sem técnico", person: null, last: true };
}

export default function SwimlaneBoard({ orders, groupBy, columns, renderCard, dnd = null, columnTools = null }) {
  const [collapsed, setCollapsed] = useState(() => new Set());
  // Uma busca/ordem por coluna, a mesma em todas as raias (os cabeçalhos se repetem em cada uma)
  const [columnViews, setColumnViews] = useState({});

  const lanes = useMemo(() => {
    const map = new Map();
    for (const os of orders) {
      const lane = laneOf(os, groupBy);
      if (!map.has(lane.key)) map.set(lane.key, { ...lane, items: [] });
      map.get(lane.key).items.push(os);
    }
    return [...map.values()].sort((a, b) => (a.last ? 1 : b.last ? -1 : b.items.length - a.items.length || a.label.localeCompare(b.label, "pt-BR")));
  }, [orders, groupBy]);

  // Cancelada só ganha coluna se houver alguma; nas raias nenhuma coluna some individualmente,
  // para as colunas ficarem alinhadas de uma raia para outra (sem nenhuma, fica oculta e só aparece ao arrastar)
  const hasCancelled = orders.some((o) => o.status === "CANCELADA");
  const laneColumns = columns.map((c) => ({ ...c, hideWhenEmpty: !!c.hideWhenEmpty && !hasCancelled }));

  const toggle = (key) => setCollapsed((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  return (
    <div className="space-y-4">
      {lanes.map((lane) => {
        const open = !collapsed.has(lane.key);
        const itemsBy = Object.fromEntries(laneColumns.map((c) => [c.key, lane.items.filter((o) => o.status === c.key)]));
        return (
          <section key={lane.key}>
            <button
              type="button"
              onClick={() => toggle(lane.key)}
              aria-expanded={open}
              className="mb-2 flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left hover:bg-slate-200/50 dark:hover:bg-gray-800/60"
            >
              <ChevronDown size={14} className={`shrink-0 text-slate-500 transition ${open ? "" : "-rotate-90"}`} />
              {groupBy === "tipo" ? (
                <span style={tipoTint(lane.tipo)} className="inline-flex h-5 w-5 items-center justify-center rounded-md"><ClipboardList size={12} /></span>
              ) : (
                <Avatar name={lane.person} userId={lane.personId} size="sm" />
              )}
              <span className="text-sm font-medium text-slate-800 dark:text-gray-100">{lane.label}</span>
              <span className="text-xs text-slate-500 dark:text-gray-500">{lane.items.length} OS</span>
            </button>
            {open && (
              <KanbanBoard
                columns={laneColumns}
                itemsBy={itemsBy}
                renderCard={renderCard}
                dnd={dnd}
                columnTools={columnTools}
                columnViews={columnViews}
                onColumnViewsChange={setColumnViews}
                emptyLabel="—"
                minColWidth="min-w-[260px]"
                maxHeight="max-h-[46vh]"
              />
            )}
          </section>
        );
      })}
    </div>
  );
}
