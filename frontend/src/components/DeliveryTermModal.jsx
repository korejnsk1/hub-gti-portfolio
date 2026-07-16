import { useState } from "react";
import { api } from "../lib/api";
import { Spinner } from "./ui";
import { X, Image as ImageIcon, AlertTriangle, PackageCheck } from "lucide-react";

// Termo eletrônico de recebimento de equipamento — texto legal reproduzido
// integralmente conforme fornecido pela GTI/ORGAO. Não editar sem autorização.
const TERM_PARAGRAPHS = [
  "Recebi o equipamento descrito nesta solicitação em perfeitas condições aparentes de funcionamento, após a conclusão dos serviços realizados pela Gerência de Tecnologia da Informação (GTI).",
  "O equipamento destina-se exclusivamente ao desempenho das minhas atividades funcionais no âmbito da Secretaria de Estado (órgão de exemplo) (ORGAO).",
  "Comprometo-me a utilizar o equipamento de forma adequada, zelando por sua conservação, integridade e segurança, observando as normas internas da ORGAO.",
  "Estou ciente de que qualquer perda, furto, roubo, dano ou irregularidade deverá ser comunicada imediatamente à Gerência de Tecnologia da Informação (GTI).",
  "Comprometo-me a devolver o equipamento sempre que solicitado pela Administração ou quando houver substituição, manutenção, desligamento, mudança de lotação ou qualquer outra situação que exija sua devolução, ressalvado o desgaste natural decorrente do uso regular.",
  "Estou ciente de que este aceite eletrônico possui validade equivalente à assinatura no termo físico, ficando registrado no HUB GTI juntamente com a data, hora, usuário autenticado e demais informações necessárias para fins de auditoria e rastreabilidade.",
  "Declaro estar ciente de que o descumprimento das responsabilidades assumidas neste termo poderá ensejar a adoção das medidas administrativas cabíveis, sem prejuízo de eventual apuração de responsabilidade, quando aplicável.",
];

export default function DeliveryTermModal({ os, onClose, onConfirmed }) {
  const [agreed, setAgreed]   = useState(false);
  const [photo, setPhoto]     = useState("");
  const [photoErr, setPhotoErr] = useState("");
  const [saving, setSaving]   = useState(false);
  const [err, setErr]         = useState("");

  function handlePhotoFile(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setPhotoErr("Imagem muito grande. Máximo 5 MB.");
      return;
    }
    setPhotoErr("");
    const reader = new FileReader();
    reader.onload = (ev) => setPhoto(ev.target.result);
    reader.readAsDataURL(file);
  }

  async function handleConfirm() {
    if (!agreed) { setErr("Você precisa declarar que leu e concorda com os termos."); return; }
    if (!photo)  { setErr("Anexe uma foto do recebimento."); return; }
    setErr("");
    setSaving(true);
    try {
      const res = await api.post(`/work-orders/${os.id}/delivery-term`, { photo });
      onConfirmed?.(res.data);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao confirmar recebimento");
    } finally {
      setSaving(false);
    }
  }

  const local = os.formData?.local || os.formData?.nomeEvento || null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="card w-full max-w-lg p-6 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400">
              <PackageCheck size={20} />
            </span>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-gray-100">Termo Eletrônico de Recebimento de Equipamento</h3>
              <p className="text-xs text-slate-500 dark:text-gray-400">
                OS {os.osNumber}
                {os.tipo?.name ? ` · ${os.tipo.name}` : ""}
                {local ? ` · ${local}` : ""}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-red-500 transition shrink-0">
            <X size={18} />
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800/60 p-4 space-y-3 text-sm text-slate-700 dark:text-gray-300">
          <p className="font-medium text-slate-800 dark:text-gray-100">Ao confirmar o recebimento do equipamento, declaro que:</p>
          <ul className="space-y-2 list-disc pl-4">
            {TERM_PARAGRAPHS.map((p, i) => <li key={i}>{p}</li>)}
          </ul>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span>Atenção: ao confirmar o recebimento, este aceite será registrado de forma permanente no HUB GTI e não poderá ser desfeito.</span>
        </div>

        {/* Foto do recebimento */}
        <div>
          <label className="field-label">Foto do recebimento *</label>
          {photo ? (
            <div className="relative inline-block">
              <img src={photo} alt="Foto do recebimento" className="max-h-48 rounded-lg border border-slate-200 dark:border-gray-700 object-contain" />
              <button
                type="button"
                onClick={() => setPhoto("")}
                className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition"
                title="Remover foto"
              >
                <X size={12} />
              </button>
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 dark:border-gray-700 py-6 cursor-pointer hover:border-brand-400 dark:hover:border-brand-600 transition text-slate-400 dark:text-gray-500">
              <ImageIcon size={20} />
              <span className="text-xs">Selecionar foto do equipamento recebido</span>
              <input type="file" accept="image/*" className="sr-only" onChange={handlePhotoFile} />
            </label>
          )}
          {photoErr && <p className="text-xs text-red-500 dark:text-red-400 mt-1">{photoErr}</p>}
        </div>

        <label className="flex items-start gap-2 cursor-pointer">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="h-4 w-4 rounded mt-0.5" />
          <span className="text-sm text-slate-700 dark:text-gray-300">Declaro que li e concordo com os termos acima.</span>
        </label>

        {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={saving || !agreed || !photo}
            className="btn-primary text-sm py-2 px-4 flex items-center gap-1.5 disabled:opacity-50"
          >
            {saving && <Spinner className="h-4 w-4" />}
            Confirmar Recebimento
          </button>
        </div>
      </div>
    </div>
  );
}
