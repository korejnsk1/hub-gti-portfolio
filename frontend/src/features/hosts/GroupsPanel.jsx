import { useState } from "react";
import { Check, Crosshair, Layers, Plus, Search, Trash2, X } from "lucide-react";
import { ColorPicker } from "../sector/IdentityPickers";
import { SECTOR_COLORS } from "../sector/sectorIcons";
import { GroupDot } from "./hostUi";
import { hostMatches } from "./hostMap";

export const GROUP_COLORS = SECTOR_COLORS;

export function GroupList({ groups, onSelect, onCreate, onByName }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-gray-500">Grupos ({groups.length})</h3>
        <button type="button" onClick={onCreate} className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">
          <Plus size={13} /> Novo grupo
        </button>
      </div>
      {groups.length === 0 ? (
        <div className="space-y-2 rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-500 dark:border-gray-700 dark:text-gray-400">
          <p>Agrupe computadores para vê-los dentro de um círculo colorido no mapa. Pelo nome, ORG-ADM001 vai para o grupo ORG; os grupos ficam gravados para todos os administradores.</p>
          <button type="button" onClick={onByName} className="btn-secondary px-2.5 py-1 text-xs">
            <Layers size={13} /> Agrupar pelo nome
          </button>
        </div>
      ) : (
        <>
          <ul className="space-y-1">
            {groups.map((g) => (
              <li key={g.id}>
                <button type="button" onClick={() => onSelect(g.id)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition hover:bg-slate-50 dark:hover:bg-white/5">
                  <GroupDot color={g.color} size={12} />
                  <span className="min-w-0 flex-1 truncate text-slate-800 dark:text-gray-100">{g.name}</span>
                  <span className="text-xs tabular-nums text-slate-400">{g.hostIds.length}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={onByName} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 dark:text-gray-400 dark:hover:text-gray-200">
            <Layers size={12} /> Agrupar pelo nome (sem grupo e os ORG- fora da sigla)
          </button>
        </>
      )}
    </section>
  );
}

export function GroupForm({ group, groups, hosts, initialHostIds = [], onSave, onCancel, onDelete, onFocus }) {
  const [name, setName] = useState(group?.name ?? "");
  const [color, setColor] = useState(group?.color ?? GROUP_COLORS[groups.length % GROUP_COLORS.length]);
  const [members, setMembers] = useState(() => new Set(group?.hostIds ?? initialHostIds));
  const [filter, setFilter] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Os que já vêm marcados (do grupo ou da seleção no mapa) ficam no topo; a ordem não muda ao marcar
  const [order] = useState(() => {
    const first = new Set(group?.hostIds ?? initialHostIds);
    return [...hosts.filter((h) => first.has(h.id)), ...hosts.filter((h) => !first.has(h.id))];
  });
  const shown = order.filter((h) => hostMatches(h, filter));
  const allShownOn = shown.length > 0 && shown.every((h) => members.has(h.id));
  const toggleShown = () => setMembers((prev) => {
    const next = new Set(prev);
    for (const h of shown) if (allShownOn) next.delete(h.id); else next.add(h.id);
    return next;
  });
  const otherGroup = (hostId) => groups.find((g) => g.id !== group?.id && g.hostIds.includes(hostId));
  const toggle = (id) => setMembers((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const valid = name.trim().length >= 2;

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (valid) onSave({ name: name.trim(), color, hostIds: [...members] }); }}>
      <header className="flex items-center gap-3">
        <GroupDot color={color} size={14} />
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold text-slate-900 dark:text-gray-100">{group ? "Editar grupo" : "Novo grupo"}</h2>
        {group && onFocus && (
          <button type="button" onClick={onFocus} title="Centralizar no mapa" aria-label="Centralizar no mapa" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10 dark:hover:text-gray-200">
            <Crosshair size={16} />
          </button>
        )}
        <button type="button" onClick={onCancel} aria-label="Fechar" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10 dark:hover:text-gray-200">
          <X size={16} />
        </button>
      </header>

      <div>
        <label className="field-label" htmlFor="group-name">Nome *</label>
        <input id="group-name" autoFocus={!group} className="field-input" maxLength={40} placeholder="Ex.: Recursos Humanos" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <span className="field-label">Cor</span>
        <ColorPicker value={color} onChange={setColor} />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="field-label !mb-0">Computadores ({members.size})</span>
          {shown.length > 0 && (
            <button type="button" onClick={toggleShown} className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">
              {allShownOn ? "Desmarcar" : "Marcar"} {filter.trim() ? `os ${shown.length} filtrados` : "todos"}
            </button>
          )}
        </div>
        <label className="relative block">
          <span className="sr-only">Filtrar computadores</span>
          <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
            placeholder="Filtrar: RH, 10.20.3, Financeiro…"
            className="field-input py-1.5 pl-8 text-sm"
          />
        </label>
        <ul className="max-h-72 space-y-0.5 overflow-y-auto rounded-xl border border-slate-200 p-1 dark:border-gray-700">
          {shown.length === 0 && <li className="px-2 py-3 text-center text-xs text-slate-400">Nenhum computador com “{filter.trim()}”.</li>}
          {shown.map((h) => {
            const other = otherGroup(h.id);
            const on = members.has(h.id);
            return (
              <li key={h.id}>
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50 dark:hover:bg-white/5">
                  <input type="checkbox" checked={on} onChange={() => toggle(h.id)} className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-slate-800 dark:text-gray-100">{h.hostname}</span>
                    <span className="block truncate text-xs text-slate-500 dark:text-gray-400">{h.department}</span>
                  </span>
                  {other && (
                    <span className="flex shrink-0 items-center gap-1 text-[11px] text-slate-400" title={on ? `Sai de ${other.name}` : `Está em ${other.name}`}>
                      <GroupDot color={other.color} size={8} /> {on ? "sai de " : ""}{other.name}
                    </span>
                  )}
                </label>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex items-center justify-between gap-2">
        {group ? (
          confirmDelete ? (
            <span className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-gray-300">
              Excluir o grupo?
              <button type="button" onClick={onDelete} className="rounded-md bg-red-600 px-2 py-1 font-medium text-white hover:bg-red-700">Excluir</button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-md px-2 py-1 hover:bg-slate-100 dark:hover:bg-white/10">Não</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:underline dark:text-red-400">
              <Trash2 size={13} /> Excluir grupo
            </button>
          )
        ) : <span />}
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="btn-secondary px-3 py-1.5 text-sm">Cancelar</button>
          <button type="submit" disabled={!valid} className="btn-primary px-3 py-1.5 text-sm"><Check size={14} /> Salvar</button>
        </div>
      </div>
      <p className="text-[11px] text-slate-400 dark:text-gray-500">Os computadores que entram no grupo vão para perto dele no mapa. Excluir o grupo não mexe nos computadores.</p>
    </form>
  );
}
