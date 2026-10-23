import { useState } from "react";
import { AlertTriangle, Ban, CheckCircle2, Clock, Flag, ImageIcon, RotateCcw, X } from "lucide-react";
import { Alert, Spinner } from "../../components/ui";
import { STATUS_LABEL } from "../../lib/statuses";
import { DONE_STATUSES, NUCLEO_LABEL, PAUSED_STATUSES, TRANSITION_LABEL, TRANSITION_LABEL_REMOTE } from "./constants";
import NucleoCheck, { nucleoChange } from "../tickets/components/NucleoCheck";

// "Próximo passo": só os campos que o status atual pede. Atribuir técnico ao visualizar,
// causa/solução/tombos ao concluir; unidade, núcleo e nota interna ficam recolhidos para não
// poluir. As regras de transição continuam no servidor (este cartão só monta o pedido).

function Banner({ icon: Icon, children }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-700 dark:bg-gray-800 dark:text-gray-200">
      <Icon size={16} className="shrink-0 text-slate-400" /> {children}
    </div>
  );
}

function Counter({ value, bad }) {
  return (
    <div className="mt-0.5 flex items-center justify-between">
      {bad ? <p className="text-xs text-red-500 dark:text-red-400">Não pode conter apenas espaços em branco</p> : <span />}
      <span className="text-[11px] text-slate-400 dark:text-gray-500">{value.length} car.</span>
    </div>
  );
}

export default function NextStepCard({
  ticket, canTransition, canPauseOrResume, form, setForm, techs, userId, inventoryRequests,
  unitOptions, unitSelections, setUnitSelections, noteImageErr, onNoteImage, err, loading, isDirty,
  primary, onTransition, onReopen, onResume, onChangeFlag,
}) {
  const [showNote, setShowNote] = useState(false);
  const allowed = ticket.allowedNext ?? [];
  const status = ticket.status;
  const labels = ticket.isRemote ? TRANSITION_LABEL_REMOTE : TRANSITION_LABEL;
  const buttons = allowed.filter((n) => !(n === "EN_ROUTE" && (ticket.isRemote || ticket.presential === false)));
  const noteOpen = showNote || !!form.internalNote || !!form.internalNoteImage;
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  return (
    <section id="next-step" className="card space-y-3 p-5">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-gray-100">Próximo passo</h3>

      {!canTransition && <Banner icon={Ban}>Apenas técnicos e administradores podem alterar o status do chamado.</Banner>}

      {canTransition && DONE_STATUSES.includes(status) && (
        <>
          <Banner icon={status === "CANCELADO" ? Ban : CheckCircle2}>{status === "CANCELADO" ? "Chamado cancelado" : "Chamado concluído"}</Banner>
          <button type="button" onClick={onReopen} disabled={loading} className="btn-secondary w-full justify-center py-2 text-sm"><RotateCcw size={14} /> Reabrir chamado</button>
        </>
      )}

      {canPauseOrResume && PAUSED_STATUSES.includes(status) && (
        <>
          <Banner icon={Clock}>{status === "PAUSADO" ? (ticket.pauseFlag ? `Chamado pausado: ${ticket.pauseFlag.label}` : "Chamado pausado") : "Chamado em manutenção"}</Banner>
          {ticket.pauseNote && <p className="px-1 text-xs text-slate-500 dark:text-gray-400">{ticket.pauseNote}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={onResume} disabled={loading} className="btn-secondary flex-1 justify-center py-2 text-sm"><RotateCcw size={14} /> Retomar chamado</button>
            {onChangeFlag && <button type="button" onClick={onChangeFlag} disabled={loading} className="btn-secondary justify-center px-3 py-2 text-sm"><Flag size={14} /> Trocar flag</button>}
          </div>
        </>
      )}

      {canTransition && allowed.length === 0 && !DONE_STATUSES.includes(status) && !PAUSED_STATUSES.includes(status) && (
        <p className="text-sm text-slate-500 dark:text-gray-400">Nenhuma ação disponível agora{ticket.approvalStatus === "PENDING" ? ": o chamado aguarda a aprovação do chefe." : "."}</p>
      )}

      {canTransition && allowed.length > 0 && (
        <>
          {allowed.includes("VIEWED") && (
            <>
              <div>
                <label className="field-label">Técnico responsável</label>
                {/* Escolher a si mesmo = assumir (caixa desmarcada por padrão); outra pessoa = transferir (marcada) */}
                <select
                  className="field-input"
                  value={form.assignedTechId}
                  onChange={(e) => set({ assignedTechId: e.target.value, moveNucleo: !!e.target.value && String(e.target.value) !== String(userId) })}
                >
                  <option value="">Selecione o técnico…</option>
                  {techs.map((t) => <option key={t.id} value={t.id}>{t.name}{t.unit ? ` (${t.unit.name})` : ""}</option>)}
                </select>
                {(() => {
                  const target = techs.find((t) => String(t.id) === String(form.assignedTechId));
                  const self = String(form.assignedTechId) === String(userId);
                  const current = ticket.nucleoResponsavel ? NUCLEO_LABEL[ticket.nucleoResponsavel]?.split(" – ")[0] ?? ticket.nucleoResponsavel : null;
                  if (!target || !nucleoChange(ticket.nucleoResponsavel, target.nucleoResponsavel)) {
                    return <p className="mt-1 text-[11px] text-slate-400 dark:text-gray-500">O chamado continua {current ? `no ${current}` : "no grupo em que foi criado"}.</p>;
                  }
                  return (
                    <div className="mt-1.5 space-y-0.5">
                      <NucleoCheck
                        checked={!!form.moveNucleo}
                        onChange={(v) => set({ moveNucleo: v })}
                        label={self ? "Levar para o meu núcleo" : "Transferir para o núcleo do técnico"}
                        nucleo={target.nucleoResponsavel}
                      />
                      <p className="text-[11px] text-slate-400 dark:text-gray-500">
                        {form.moveNucleo ? `O chamado vai do ${current ?? "GTI"} para o ${target.nucleoResponsavel}.` : `O chamado continua ${current ? `no ${current}` : "no grupo em que foi criado"}.`}
                      </p>
                    </div>
                  );
                })()}
              </div>
            </>
          )}

          {allowed.includes("COMPLETED") && ticket.requiresCauseSolution !== false && (
            <>
              <div>
                <label className="field-label">Causa do problema *</label>
                <textarea rows={2} className="field-input resize-none" placeholder="Descreva a causa…" value={form.cause} onChange={(e) => set({ cause: e.target.value })} />
                <Counter value={form.cause} bad={form.cause && !form.cause.trim()} />
              </div>
              <div>
                <label className="field-label">Solução aplicada *</label>
                <textarea rows={2} className="field-input resize-none" placeholder="Descreva a solução…" value={form.solution} onChange={(e) => set({ solution: e.target.value })} />
                <Counter value={form.solution} bad={form.solution && !form.solution.trim()} />
              </div>
            </>
          )}

          {allowed.includes("COMPLETED") && inventoryRequests.length > 0 && (
            <div className="space-y-3">
              {inventoryRequests.map((r) => {
                const options = unitOptions[r.itemId] || [];
                if (options.length === 0) return null;
                const count = Math.max(1, Math.floor(Number(r.quantity) || 1));
                const chosen = unitSelections[r.itemId] || [];
                return (
                  <div key={r.itemId} className="space-y-1.5">
                    <label className="field-label">{count > 1 ? `Unidades entregues — ${r.itemName} (${count})` : `Unidade entregue — ${r.itemName}`}</label>
                    {Array.from({ length: count }, (_, n) => (
                      <select
                        key={n}
                        className="field-input"
                        value={chosen[n] || ""}
                        onChange={(e) => {
                          const next = [...chosen];
                          next[n] = e.target.value;
                          setUnitSelections({ ...unitSelections, [r.itemId]: next });
                        }}
                      >
                        <option value="">{count > 1 ? `Unidade ${n + 1}: não especificar tombo` : "Não especificar tombo"}</option>
                        {options
                          .filter((u) => !chosen.some((c, j) => j !== n && String(c) === String(u.id)))
                          .map((u) => <option key={u.id} value={u.id}>{u.tombo || `Unidade #${u.id}`}</option>)}
                      </select>
                    ))}
                  </div>
                );
              })}
            </div>
          )}

          {allowed.includes("COMPLETED") && (
            <div>
              <label className="field-label flex flex-wrap items-center gap-x-2 gap-y-1">
                Mensagem de conclusão
                <span className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-gray-700 dark:text-gray-400">VISÍVEL AO SOLICITANTE</span>
              </label>
              <textarea rows={2} className="field-input resize-none" placeholder="Ex.: Problema resolvido. Reinicie o computador caso necessário…" value={form.completionNote} onChange={(e) => set({ completionNote: e.target.value })} />
            </div>
          )}

          {!noteOpen ? (
            <button type="button" onClick={() => setShowNote(true)} className="text-xs font-medium text-slate-500 hover:text-brand-600 dark:text-gray-400 dark:hover:text-brand-400">+ Adicionar nota interna</button>
          ) : (
            <div>
              <label className="field-label flex flex-wrap items-center gap-x-2 gap-y-1">
                Nota interna
                <span className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium tracking-wide text-slate-500 dark:bg-gray-700 dark:text-gray-400">NÃO VISÍVEL AO SOLICITANTE</span>
              </label>
              <textarea rows={2} className="field-input resize-none" placeholder="Observações internas da equipe técnica…" value={form.internalNote} onChange={(e) => set({ internalNote: e.target.value })} />
              {form.internalNoteImage ? (
                <div className="relative mt-2 inline-block">
                  <img src={form.internalNoteImage} alt="Anexo da nota interna" className="h-20 w-20 rounded-lg border border-slate-200 object-cover dark:border-gray-700" />
                  <button type="button" onClick={() => set({ internalNoteImage: null })} aria-label="Remover imagem" className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-slate-700 text-white transition hover:bg-red-600"><X size={11} /></button>
                </div>
              ) : (
                <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-500 transition hover:text-brand-600 dark:text-gray-400 dark:hover:text-brand-400">
                  <ImageIcon size={13} /> Anexar imagem
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => { onNoteImage(e.target.files[0]); e.target.value = ""; }} />
                </label>
              )}
              {noteImageErr && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{noteImageErr}</p>}
            </div>
          )}

          {isDirty && (
            <p className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-gray-800 dark:text-gray-300">
              <AlertTriangle size={13} className="shrink-0 text-slate-400" /> Informações não salvas — use um dos botões abaixo para registrar.
            </p>
          )}
          <Alert message={err} />

          <div className="space-y-2 pt-1">
            {buttons.map((next) => {
              const missingCauseSol = next === "COMPLETED" && ticket.requiresCauseSolution !== false && (!form.cause.trim() || !form.solution.trim());
              const missingAssignment = next === "VIEWED" && !form.assignedTechId;
              return (
                <div key={next}>
                  <button
                    type="button"
                    disabled={loading || missingCauseSol || missingAssignment}
                    onClick={() => onTransition(next)}
                    className={`${next === primary ? "btn-primary" : "btn-secondary"} w-full justify-center disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    {loading ? <Spinner className="h-4 w-4 !text-current" /> : <CheckCircle2 size={15} />}
                    {labels[next] || `→ ${STATUS_LABEL[next]}`}
                  </button>
                  {missingCauseSol && <p className="mt-1 text-center text-[11px] text-slate-500 dark:text-gray-400">Preencha causa e solução para concluir</p>}
                  {missingAssignment && <p className="mt-1 text-center text-[11px] text-slate-500 dark:text-gray-400">Selecione o técnico para visualizar</p>}
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
