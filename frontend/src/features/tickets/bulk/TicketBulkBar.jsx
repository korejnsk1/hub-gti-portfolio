import { useState } from "react";
import { Ban, Pause, Play, UserCheck, Users2 } from "lucide-react";
import { api } from "../../../lib/api";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { BulkBar, BulkButton, BulkDialog, BulkResult } from "../../selection/BulkUi";
import { runBulk, summarize } from "../../selection/runBulk";
import { useSelection } from "../../selection/SelectionContext";

// Ações em lote sobre os chamados selecionados no quadro. Cada chamado passa pelas mesmas chamadas
// e regras de quando é feito um a um (o servidor valida); o que não se aplica é ignorado com o
// motivo, e o que falha continua selecionado para tentar de novo.

const IN_PROGRESS = ["VIEWED", "EN_ROUTE", "IN_SERVICE", "PAUSADO", "MANUTENCAO"];
const RUNNING = ["OPEN", "VIEWED", "EN_ROUTE", "IN_SERVICE"];
const PAUSED = ["PAUSADO", "MANUTENCAO"];
const DONE = ["COMPLETED", "CANCELADO"];

export default function TicketBulkBar({ tickets, onReload }) {
  const sel = useSelection();
  const { user } = useAuth();
  const addToast = useToast();
  const [dialog, setDialog] = useState(null); // "transfer" | "pause" | "cancel"
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(null);
  const [technicians, setTechnicians] = useState(null);
  const [techId, setTechId] = useState("");
  const [reason, setReason] = useState("");
  const [showToUser, setShowToUser] = useState(false);

  const chosen = tickets.filter((t) => sel.has(t.id));

  async function execute(title, worker) {
    setBusy(true);
    const results = await runBulk(chosen, worker);
    setBusy(false);
    setDialog(null);
    setReason("");
    setTechId("");
    setShowToUser(false);
    const { ok, failed } = summarize(results);
    // Só o que falhou continua selecionado, para tentar de novo
    sel.set(failed.map((r) => r.item.id));
    if (failed.length === 0 && ok.length === results.length) {
      addToast({ message: `${title}: ${ok.length} chamado${ok.length !== 1 ? "s" : ""}`, type: "success" });
    } else {
      setReport({ title, results });
    }
    onReload?.();
  }

  const assume = () => execute("Chamados assumidos", async (t) => {
    if (t.technician?.id === user.id) return { skip: "já está com você" };
    // Núcleo e unidade passam para os de quem assume (admin sem núcleo não altera)
    const mine = {};
    if (user.nucleoResponsavel) mine.nucleoResponsavel = user.nucleoResponsavel;
    if (user.unit?.id) mine.unitId = user.unit.id;
    if (t.status === "OPEN" && !t.technician) {
      if (t.approvalStatus === "PENDING") return { skip: "aguarda aprovação do chefe" };
      if (t.approvalStatus === "REJECTED") return { skip: "reprovado pelo chefe" };
      await api.post(`/tickets/${t.id}/transition`, { toStatus: "VIEWED", assignedTechId: user.id, ...mine });
      return null;
    }
    if (t.technician && IN_PROGRESS.includes(t.status)) {
      await api.patch(`/tickets/${t.id}/assign`, { assignedTechId: user.id, ...mine });
      return null;
    }
    return { skip: "o status atual não permite assumir" };
  });

  const transfer = () => execute("Chamados transferidos", async (t) => {
    if (!IN_PROGRESS.includes(t.status)) return { skip: "só chamados em andamento podem ser transferidos" };
    if (t.technician?.id === Number(techId)) return { skip: "já está com esse técnico" };
    await api.patch(`/tickets/${t.id}/assign`, { assignedTechId: Number(techId) });
    return null;
  });

  const pause = () => execute("Chamados pausados", async (t) => {
    if (!RUNNING.includes(t.status)) return { skip: "só chamados em andamento podem ser pausados" };
    await api.post(`/tickets/${t.id}/pause`, { reason: reason.trim() || undefined });
    return null;
  });

  // Retoma os pausados ou em manutenção; o servidor devolve cada um ao status em que estava
  const resume = () => execute("Chamados retomados", async (t) => {
    if (!PAUSED.includes(t.status)) return { skip: "não está pausado nem em manutenção" };
    await api.post(`/tickets/${t.id}/resume`);
    return null;
  });

  const cancel = () => execute("Chamados cancelados", async (t) => {
    if (DONE.includes(t.status)) return { skip: "já está encerrado" };
    await api.post(`/tickets/${t.id}/cancel`, { reason: reason.trim() || undefined, showToUser });
    return null;
  });

  async function openTransfer() {
    setDialog("transfer");
    if (!technicians) {
      try { setTechnicians((await api.get("/technicians")).data); } catch { setTechnicians([]); }
    }
  }

  const n = chosen.length;
  const subtitle = `${n} chamado${n !== 1 ? "s" : ""} selecionado${n !== 1 ? "s" : ""}`;

  return (
    <>
      <BulkBar count={sel.count} noun={{ one: "chamado", many: "chamados" }} onClear={sel.clear}>
        <BulkButton icon={UserCheck} onClick={assume} disabled={busy} title="Passar os chamados para você">Assumir</BulkButton>
        <BulkButton icon={Users2} onClick={openTransfer} disabled={busy} title="Passar para outro técnico">Transferir</BulkButton>
        <BulkButton icon={Pause} onClick={() => setDialog("pause")} disabled={busy} title="Pausar os chamados em andamento">Pausar</BulkButton>
        <BulkButton icon={Play} onClick={resume} disabled={busy} title="Retomar os chamados pausados ou em manutenção">Retomar</BulkButton>
        <BulkButton icon={Ban} onClick={() => setDialog("cancel")} disabled={busy} title="Cancelar os chamados">Cancelar</BulkButton>
      </BulkBar>

      {dialog === "transfer" && (
        <BulkDialog title="Transferir chamados" subtitle={subtitle} onClose={() => setDialog(null)} onConfirm={transfer} confirmLabel="Transferir" confirmDisabled={!techId} busy={busy}>
          <div>
            <label className="field-label">Novo técnico responsável</label>
            <select className="field-input" value={techId} onChange={(e) => setTechId(e.target.value)} disabled={!technicians}>
              <option value="">{technicians ? "Selecione o técnico…" : "Carregando…"}</option>
              {(technicians ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}{t.unit ? ` (${t.unit.name})` : ""}</option>)}
            </select>
            <p className="mt-1.5 text-[11px] text-slate-400 dark:text-gray-500">Unidade e núcleo dos chamados passam para os do novo técnico. Só chamados em andamento são transferidos.</p>
          </div>
        </BulkDialog>
      )}

      {dialog === "pause" && (
        <BulkDialog title="Pausar chamados" subtitle={subtitle} onClose={() => setDialog(null)} onConfirm={pause} confirmLabel="Pausar" busy={busy}>
          <div>
            <label className="field-label">Motivo (opcional)</label>
            <textarea rows={3} className="field-input resize-none" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: aguardando peça" />
          </div>
        </BulkDialog>
      )}

      {dialog === "cancel" && (
        <BulkDialog title="Cancelar chamados" subtitle={subtitle} onClose={() => setDialog(null)} onConfirm={cancel} confirmLabel="Cancelar chamados" danger busy={busy}>
          <div className="space-y-2.5">
            <div>
              <label className="field-label">Motivo (opcional)</label>
              <textarea rows={3} className="field-input resize-none" value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-gray-300">
              <input type="checkbox" checked={showToUser} onChange={(e) => setShowToUser(e.target.checked)} /> Mostrar o motivo ao solicitante
            </label>
            <p className="text-[11px] text-slate-400 dark:text-gray-500">Chamados cancelados podem ser reabertos um a um. Os já encerrados são ignorados.</p>
          </div>
        </BulkDialog>
      )}

      {report && <BulkResult title={report.title} results={report.results} labelOf={(t) => t.ticketNumber} onClose={() => setReport(null)} />}
    </>
  );
}
