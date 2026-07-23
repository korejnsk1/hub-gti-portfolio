import { useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { generateGuestReceiptPdf } from "../lib/guestReceiptPdf";
import { Spinner } from "./ui";
import { X, AlertTriangle, FileDown, Check, UserCircle } from "lucide-react";

// Retirada de equipamento por alguém sem cadastro no sistema (motorista, terceiro) — não
// há como aceitar o termo digitalmente, então o técnico colhe nome/setor/contato, gera um
// documento pra imprimir e assinar na hora, e só então confirma a retirada no sistema.
export default function GuestPickupModal({ os, onClose, onConfirmed }) {
  const { user } = useAuth();
  const [name, setName]       = useState("");
  const [setor, setSetor]     = useState("");
  const [contact, setContact] = useState("");
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated]   = useState(false);
  const [saving, setSaving]   = useState(false);
  const [err, setErr]         = useState("");

  async function handleGenerate() {
    if (!name.trim()) { setErr("Informe o nome de quem está retirando o equipamento."); return; }
    setErr("");
    setGenerating(true);
    try {
      const ticket = os.tickets?.[0];
      let relatedOrders = [];
      if (ticket) {
        const res = await api.get("/work-orders", { params: { ticketId: ticket.id } });
        relatedOrders = res.data;
      }
      await generateGuestReceiptPdf(os, { name: name.trim(), setor: setor.trim(), contact: contact.trim() }, relatedOrders, { name: user?.name, cpf: user?.cpf });
      setGenerated(true);
    } catch {
      setErr("Erro ao gerar o documento.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleConfirm() {
    setErr("");
    setSaving(true);
    try {
      const res = await api.post(`/work-orders/${os.id}/delivery-term/guest`, {
        guestRecipientName: name.trim(),
        guestRecipientSetor: setor.trim() || undefined,
        guestRecipientContact: contact.trim() || undefined,
      });
      onConfirmed?.(res.data);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao confirmar retirada");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="card w-full max-w-md p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-gray-800 text-slate-600 dark:text-gray-300">
              <UserCircle size={20} />
            </span>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-gray-100">Retirada por terceiro</h3>
              <p className="text-xs text-slate-500 dark:text-gray-400">OS {os.osNumber} · sem cadastro no sistema</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-red-500 transition shrink-0">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="field-label">Nome *</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="field-input text-sm"
              placeholder="Nome de quem está retirando" disabled={generated} autoFocus />
          </div>
          <div>
            <label className="field-label">Setor <span className="text-slate-400 font-normal">(opcional)</span></label>
            <input type="text" value={setor} onChange={(e) => setSetor(e.target.value)} className="field-input text-sm"
              placeholder="Setor de origem" disabled={generated} />
          </div>
          <div>
            <label className="field-label">Contato <span className="text-slate-400 font-normal">(opcional)</span></label>
            <input type="text" value={contact} onChange={(e) => setContact(e.target.value)} className="field-input text-sm"
              placeholder="Telefone para localizar" disabled={generated} />
          </div>
        </div>

        {!generated ? (
          <div className="flex items-start gap-2 rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800/60 px-3 py-2.5 text-xs text-slate-600 dark:text-gray-400">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            <span>Gere o documento, imprima e colha a assinatura antes de confirmar a retirada.</span>
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-900/20 px-3 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
            <Check size={14} className="shrink-0 mt-0.5" />
            <span>Documento gerado. Depois de assinado em papel, confirme a retirada abaixo.</span>
          </div>
        )}

        {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          {!generated ? (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-gray-700 py-2 px-4 text-sm font-semibold text-slate-700 dark:text-gray-200 hover:bg-slate-50 dark:hover:bg-gray-800 transition disabled:opacity-50"
            >
              {generating ? <Spinner className="h-4 w-4" /> : <FileDown size={14} />}
              Gerar documento (PDF)
            </button>
          ) : (
            <button
              type="button"
              onClick={handleConfirm}
              disabled={saving}
              className="btn-primary text-sm py-2 px-4 flex items-center gap-1.5 disabled:opacity-50"
            >
              {saving && <Spinner className="h-4 w-4" />}
              Confirmar retirada assinada
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
