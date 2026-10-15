import { useState } from "react";
import { UserCheck, UserPlus } from "lucide-react";
import { api } from "../../../lib/api";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { BulkBar, BulkButton, BulkDialog, BulkResult } from "../../selection/BulkUi";
import { runBulk, summarize } from "../../selection/runBulk";
import { useSelection } from "../../selection/SelectionContext";

// Ações em lote sobre as OS selecionadas: entrar na equipe (Assumir) ou incluir outro técnico.
// Mudar o status continua só pela tela da OS, que tem regras (itens, autorização, termo) que um
// lote não pode contornar.

const CLOSED = ["CONCLUIDA", "CANCELADA"];

export default function OsBulkBar({ orders, onReload }) {
  const sel = useSelection();
  const { user } = useAuth();
  const addToast = useToast();
  const [dialog, setDialog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(null);
  const [technicians, setTechnicians] = useState(null);
  const [techId, setTechId] = useState("");

  const chosen = orders.filter((o) => sel.has(o.id));

  async function execute(title, userId) {
    setBusy(true);
    const results = await runBulk(chosen, async (os) => {
      if (CLOSED.includes(os.status)) return { skip: "OS já finalizada" };
      if (os.tecnicos?.some((t) => t.id === userId)) return { skip: "já faz parte da equipe" };
      await api.post(`/work-orders/${os.id}/tecnicos`, { userId });
      return null;
    });
    setBusy(false);
    setDialog(false);
    setTechId("");
    const { ok, failed } = summarize(results);
    sel.set(failed.map((r) => r.item.id));
    if (failed.length === 0 && ok.length === results.length) addToast({ message: `${title}: ${ok.length} OS`, type: "success" });
    else setReport({ title, results });
    onReload?.();
  }

  async function openAdd() {
    setDialog(true);
    if (!technicians) {
      try { setTechnicians((await api.get("/technicians")).data); } catch { setTechnicians([]); }
    }
  }

  const n = chosen.length;
  return (
    <>
      <BulkBar count={sel.count} noun={{ one: "OS", many: "OS" }} onClear={sel.clear}>
        <BulkButton icon={UserCheck} onClick={() => execute("OS assumidas", user.id)} disabled={busy} title="Entrar na equipe das OS">Assumir</BulkButton>
        <BulkButton icon={UserPlus} onClick={openAdd} disabled={busy} title="Incluir outro técnico nas OS">Adicionar técnico</BulkButton>
      </BulkBar>

      {dialog && (
        <BulkDialog title="Adicionar técnico" subtitle={`${n} OS selecionada${n !== 1 ? "s" : ""}`} onClose={() => setDialog(false)} onConfirm={() => execute("Técnico adicionado", Number(techId))} confirmLabel="Adicionar" confirmDisabled={!techId} busy={busy}>
          <div>
            <label className="field-label">Técnico</label>
            <select className="field-input" value={techId} onChange={(e) => setTechId(e.target.value)} disabled={!technicians}>
              <option value="">{technicians ? "Selecione o técnico…" : "Carregando…"}</option>
              {(technicians ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <p className="mt-1.5 text-[11px] text-slate-400 dark:text-gray-500">OS finalizadas e as que já têm esse técnico são ignoradas.</p>
          </div>
        </BulkDialog>
      )}

      {report && <BulkResult title={report.title} results={report.results} labelOf={(o) => o.osNumber} onClose={() => setReport(null)} />}
    </>
  );
}
