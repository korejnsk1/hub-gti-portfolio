import { useState } from "react";
import { Network, Plus, Trash2 } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import { ColorPicker } from "../sector/IdentityPickers";
import { GroupDot } from "./hostUi";

export const NETWORK_COLORS = ["#0ea5e9", "#14b8a6", "#8b5cf6", "#f59e0b", "#ec4899", "#16a34a"];

// Redes = faixas de IP (ou o switch delas) que viram bolhas próprias no mapa, ligadas à ORGAO
export function NetworkList({ networks, hosts, onSelect, onCreate }) {
  const count = (id) => hosts.filter((h) => h.networkId === id).length;
  const main = hosts.filter((h) => h.networkId == null).length;
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-gray-500">Redes ({networks.length + 1})</h3>
        <button type="button" onClick={onCreate} className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">
          <Plus size={13} /> Nova rede
        </button>
      </div>
      <ul className="space-y-1">
        <li className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-slate-500 dark:text-gray-400">
          <Network size={13} className="text-brand-600" />
          <span className="min-w-0 flex-1 truncate">Principal (o que não está em outra rede)</span>
          <span className="text-xs tabular-nums text-slate-400">{main}</span>
        </li>
        {networks.map((n) => (
          <li key={n.id}>
            <button type="button" onClick={() => onSelect(n.id)} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition hover:bg-slate-50 dark:hover:bg-white/5">
              <GroupDot color={n.color} size={12} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-slate-800 dark:text-gray-100">{n.name}</span>
                <span className="block truncate font-mono text-[11px] text-slate-400">{n.cidrs.join(", ")}</span>
              </span>
              <span className="text-xs tabular-nums text-slate-400">{count(n.id)}</span>
            </button>
          </li>
        ))}
      </ul>
      {networks.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-500 dark:border-gray-700 dark:text-gray-400">
          Separe uma faixa de IP (ex.: 10.0.47.0/24 de um prédio ou de um switch) numa bolha própria, ligada à ORGAO. Depois de criar, use Reorganizar.
        </p>
      )}
    </section>
  );
}

export function NetworkForm({ network, networks, onDone, onCancel }) {
  const addToast = useToast();
  const [name, setName] = useState(network?.name ?? "");
  const [color, setColor] = useState(network?.color ?? NETWORK_COLORS[networks.length % NETWORK_COLORS.length]);
  const [cidrs, setCidrs] = useState((network?.cidrs ?? []).join("\n"));
  const [switchHost, setSwitchHost] = useState(network?.switchHost ?? "");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const list = cidrs.split(/[\s,;]+/).map((c) => c.trim()).filter(Boolean);
  const valid = name.trim().length >= 2 && list.length > 0;

  async function run(request, message) {
    setBusy(true);
    try {
      await request();
      addToast?.({ message, type: "success" });
      onDone();
    } catch (ex) {
      addToast?.({ message: ex.response?.data?.error || "Erro ao salvar a rede", type: "error" });
    } finally {
      setBusy(false);
    }
  }

  const save = (e) => {
    e.preventDefault();
    if (!valid || busy) return;
    const body = { name: name.trim(), color, cidrs: list, switchHost: switchHost.trim() || null };
    run(() => (network ? api.patch(`/hosts/networks/${network.id}`, body) : api.post("/hosts/networks", body)), network ? "Rede salva" : `Rede ${body.name} criada`);
  };

  return (
    <form className="space-y-4" onSubmit={save}>
      <div className="flex items-center gap-2">
        <GroupDot color={color} size={14} />
        <h2 className="text-base font-semibold text-slate-900 dark:text-gray-100">{network ? "Editar rede" : "Nova rede"}</h2>
      </div>
      <div className="space-y-1">
        <label className="field-label" htmlFor="net-name">Nome *</label>
        <input id="net-name" autoFocus={!network} className="field-input" maxLength={60} placeholder="Ex.: Anexo, Switch 2º andar" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="space-y-1">
        <label className="field-label" htmlFor="net-cidrs">Faixas de IP *</label>
        <textarea id="net-cidrs" rows={3} className="field-input font-mono text-xs" placeholder={"10.0.47.0/24\n10.0.0.0/24"} value={cidrs} onChange={(e) => setCidrs(e.target.value)} />
        <p className="text-[11px] text-slate-400 dark:text-gray-500">Uma por linha. Vale a faixa mais específica: 10.0.47.0/24 ganha de 10.0.0.0/16.</p>
      </div>
      <div className="space-y-1">
        <label className="field-label" htmlFor="net-switch">Switch (opcional)</label>
        <input id="net-switch" className="field-input" maxLength={100} placeholder="Nome do switch no Zabbix" value={switchHost} onChange={(e) => setSwitchHost(e.target.value)} />
        <p className="text-[11px] text-slate-400 dark:text-gray-500">Só registro por enquanto: o Zabbix ainda não informa em qual porta cada computador está.</p>
      </div>
      <div className="space-y-1">
        <span className="field-label">Cor</span>
        <ColorPicker value={color} onChange={setColor} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {network ? (
          confirmDelete ? (
            <span className="flex items-center gap-1.5 text-xs text-red-700 dark:text-red-300">
              Os computadores voltam para a rede principal.
              <button type="button" disabled={busy} onClick={() => run(() => api.delete(`/hosts/networks/${network.id}`), `Rede ${network.name} excluída`)} className="rounded-md bg-red-600 px-2 py-1 font-medium text-white hover:bg-red-700">Excluir</button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-md px-1.5 py-1 hover:bg-slate-100 dark:hover:bg-white/10">Cancelar</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1 text-xs text-red-600 hover:underline dark:text-red-400"><Trash2 size={13} /> Excluir rede</button>
          )
        ) : <span />}
        <span className="flex gap-2">
          <button type="button" onClick={onCancel} className="btn-secondary px-3 py-1.5 text-xs">Cancelar</button>
          <button type="submit" disabled={!valid || busy} className="btn-primary px-3 py-1.5 text-xs disabled:opacity-40">{network ? "Salvar" : "Criar rede"}</button>
        </span>
      </div>
    </form>
  );
}
