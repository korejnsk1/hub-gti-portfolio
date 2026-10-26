import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Edit2, ExternalLink, MoreHorizontal, Package, PackageCheck, Plus, RotateCcw, Trash2, Webhook, Wrench } from "lucide-react";
import Popover from "../../components/kit/Popover";
import { STATUS_LABEL, STATUS_STYLE, TRANSITION_CONFIG } from "./constants";
import OsFlagChips from "../ticketFlags/OsFlagChips";

// Cabeçalho da OS, fixo ao rolar: número, tipo e situação à esquerda; à direita as ações do momento
// (iniciar/concluir em destaque) e um menu "⋯" com o que é menos frequente (cancelar, disparos, excluir).

const BTN = "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition";
const OUTLINE = `${BTN} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700`;
const OUTLINE_GREEN = `${BTN} border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400 dark:hover:bg-emerald-900/40`;
const OUTLINE_AMBER = `${BTN} border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-400 dark:hover:bg-amber-900/40`;

function MenuItem({ icon: Icon, danger, onClick, close, children }) {
  return (
    <button type="button" onClick={() => { close(); onClick(); }} className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition hover:bg-slate-100 dark:hover:bg-gray-700 ${danger ? "text-red-600 dark:text-red-400" : "text-slate-700 dark:text-gray-200"}`}>
      <Icon size={14} className="shrink-0" /> {children}
    </button>
  );
}

export default function OsHeader({ os, types, canEdit, editing, isAdmin, webhooks, blockerFor, pendingReturnItems, on }) {
  const nav = useNavigate();
  const terminal = ["CONCLUIDA", "CANCELADA"].includes(os.status);
  const done = os.status === "CONCLUIDA";
  const assetIds = (os.assets ?? []).map((a) => a.id).join(",");
  const withAssets = done && os.assets?.length > 0;

  const chain = (nextName) => {
    const type = types.find((t) => t.name === nextName);
    if (!type) return null;
    const params = new URLSearchParams({ newOs: "1", tipoId: type.id, assetIds });
    if (os.tickets[0]) params.set("ticketId", os.tickets[0].id);
    return () => nav(`/painel/os?${params.toString()}`);
  };
  const toMaintenance = withAssets && os.tipo?.name === "Recolhimento de Equipamento" ? chain("Manutenção") : null;
  const toDelivery = withAssets && os.tipo?.name === "Manutenção" ? chain("Entrega") : null;

  const transitions = os.allowedNext.filter((n) => TRANSITION_CONFIG[n] && n !== "CANCELADA");
  const canCancel = os.allowedNext.includes("CANCELADA");
  const hasMenu = canCancel || webhooks.length > 0 || isAdmin;

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-gray-800 dark:bg-gray-900/95">
      <div className="mx-auto flex max-w-[81.25rem] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 md:px-6">
        <Link to="/painel/os" className="flex items-center gap-1.5 text-sm text-slate-500 transition hover:text-slate-800 dark:text-gray-400 dark:hover:text-gray-100"><ArrowLeft size={14} /> OS</Link>
        <span className="font-mono text-base font-semibold text-slate-900 dark:text-gray-100">{os.osNumber}</span>
        {os.tipo && <span className="rounded px-1.5 py-0.5 text-xs font-medium" style={{ backgroundColor: `${os.tipo.color}22`, color: os.tipo.color }}>{os.tipo.name}</span>}
        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[os.status] || ""}`}>{STATUS_LABEL[os.status] || os.status}</span>
        <OsFlagChips flags={os.flags} max={6} size="md" />

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {transitions.map((next) => {
            const cfg = TRANSITION_CONFIG[next];
            const Icon = cfg.icon;
            const reason = blockerFor(next);
            return (
              <button key={next} type="button" onClick={() => !reason && on.transition(next)} disabled={!!reason} title={reason ?? undefined}
                className={`${BTN} ${reason ? "cursor-not-allowed bg-slate-200 text-slate-500 opacity-40 dark:bg-gray-700 dark:text-gray-400" : cfg.cls}`}>
                <Icon size={14} /> {cfg.label}
              </button>
            );
          })}
          {canEdit && pendingReturnItems.length > 0 && <button type="button" onClick={on.returnItems} className={`${BTN} bg-amber-600 text-white hover:bg-amber-700`}><PackageCheck size={14} /> Registrar Devolução ({pendingReturnItems.length})</button>}
          {done && os.tickets.length > 0 && <button type="button" onClick={() => nav(`/painel/os?newOs=1&ticketId=${os.tickets[0].id}`)} className={OUTLINE_GREEN}><Plus size={14} /> Criar OS de Acompanhamento</button>}
          {toMaintenance && <button type="button" onClick={toMaintenance} className={OUTLINE_AMBER}><Wrench size={14} /> Iniciar Manutenção</button>}
          {toDelivery && <button type="button" onClick={toDelivery} className={OUTLINE_GREEN}><Package size={14} /> Iniciar Entrega</button>}
          {canEdit && !editing && <button type="button" onClick={on.edit} className={OUTLINE}><Edit2 size={14} /> Editar OS</button>}
          {terminal && <button type="button" onClick={on.reopen} className={OUTLINE}><RotateCcw size={14} /> Reabrir OS</button>}

          {hasMenu && (
            <Popover align="right" width="w-60" className="shrink-0" trigger={({ toggle }) => (
              <button type="button" onClick={toggle} aria-label="Mais ações" title="Mais ações" className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"><MoreHorizontal size={16} /></button>
            )}>
              {({ close }) => (
                <div className="-m-2 space-y-0.5">
                  {canCancel && <MenuItem icon={TRANSITION_CONFIG.CANCELADA.icon} danger onClick={() => on.transition("CANCELADA")} close={close}>Cancelar OS</MenuItem>}
                  {webhooks.map((w) => <MenuItem key={w.id} icon={w.openInBrowser ? ExternalLink : Webhook} onClick={() => on.webhook(w)} close={close}>{w.label}</MenuItem>)}
                  {isAdmin && <MenuItem icon={Trash2} danger onClick={on.remove} close={close}>Excluir OS</MenuItem>}
                </div>
              )}
            </Popover>
          )}
        </div>
      </div>
    </header>
  );
}
