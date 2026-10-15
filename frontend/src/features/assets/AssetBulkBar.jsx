import { useState } from "react";
import { Trash2 } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import { BulkBar, BulkButton, BulkDialog, BulkResult } from "../selection/BulkUi";
import { runBulk, summarize } from "../selection/runBulk";
import { useSelection } from "../selection/SelectionContext";

// Ações em lote do Parqueamento (só admin): hoje, excluir os itens selecionados. O histórico de
// cada item é removido junto, por isso a confirmação.

const labelOf = (a) => a.tombo || a.hostname || `#${a.id}`;

export default function AssetBulkBar({ assets, onReload }) {
  const sel = useSelection();
  const addToast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(null);
  const chosen = assets.filter((a) => sel.has(a.id));

  async function remove() {
    setBusy(true);
    const results = await runBulk(chosen, async (a) => { await api.delete(`/assets/${a.id}`); return null; });
    setBusy(false);
    setConfirm(false);
    const { ok, failed } = summarize(results);
    sel.set(failed.map((r) => r.item.id));
    if (failed.length === 0) addToast({ message: `${ok.length} ${ok.length === 1 ? "item excluído" : "itens excluídos"}`, type: "success" });
    else setReport({ title: "Exclusão de itens", results });
    onReload?.();
  }

  const n = chosen.length;
  return (
    <>
      <BulkBar count={sel.count} noun={{ one: "item", many: "itens" }} onClear={sel.clear}>
        <BulkButton icon={Trash2} onClick={() => setConfirm(true)} disabled={busy} title="Excluir os itens selecionados">Excluir</BulkButton>
      </BulkBar>

      {confirm && (
        <BulkDialog title={`Excluir ${n} ${n === 1 ? "item" : "itens"}?`} subtitle="Esta ação não pode ser desfeita." onClose={() => setConfirm(false)} onConfirm={remove} confirmLabel="Excluir" danger busy={busy}>
          <p className="text-sm text-slate-700 dark:text-gray-300">Todo o histórico dos itens selecionados será removido junto.</p>
        </BulkDialog>
      )}

      {report && <BulkResult title={report.title} results={report.results} labelOf={labelOf} onClose={() => setReport(null)} />}
    </>
  );
}
