import { Printer, ShieldCheck, ChevronRight } from "lucide-react";
import { PRINTER_COUNTER_MODELS } from "./forms";
import DeptSelect from "./DeptSelect";

// ── Formulários extras por tipo ──────────────────────────────────────────────
export default function ExtraFields({ formType, fields, setFields, departments, wppPhone }) {
  const set = (key, val) => setFields((prev) => ({ ...prev, [key]: val }));

  if (formType === "whatsapp_print") {
    return (
      <div className="rounded-xl border border-green-200 dark:border-green-700/60 bg-green-50 dark:bg-green-900/15 p-4 space-y-2 mt-1">
        <div className="flex items-center gap-2 text-sm font-semibold text-green-800 dark:text-green-300">
          <span className="text-base leading-none">📲</span> Envio por WhatsApp
        </div>
        <p className="text-xs text-green-700 dark:text-green-400 leading-relaxed">
          Após confirmar o chamado, um botão abrirá o WhatsApp da GTI com uma mensagem já preenchida
          contendo seu nome e o número do protocolo. Basta anexar o arquivo e enviar.
        </p>
      </div>
    );
  }

  if (formType === "printer_counter") {
    const selectedModel = PRINTER_COUNTER_MODELS.find((m) => m.id === fields.printerModel);
    return (
      <div className="space-y-3 pt-1">
        <div>
          <label className="field-label">Bloco / localização *</label>
          <input
            className="field-input"
            placeholder="Ex: Bloco A, 2º andar"
            value={fields.block || ""}
            onChange={(e) => set("block", e.target.value)}
          />
        </div>

        <div>
          <label className="field-label">Modelo da impressora *</label>
          <div className="space-y-2 mt-1">
            {PRINTER_COUNTER_MODELS.map((m) => (
              <label
                key={m.id}
                className={`flex items-center gap-3 rounded-xl border cursor-pointer p-3 transition ${
                  fields.printerModel === m.id
                    ? "border-brand-500 bg-brand-50 dark:bg-brand-900/20 ring-1 ring-brand-500/30"
                    : "border-slate-200 dark:border-gray-700 hover:border-slate-300 dark:hover:border-gray-600 hover:bg-slate-50 dark:hover:bg-gray-800"
                }`}
              >
                <div className={`h-4 w-4 shrink-0 rounded-full border-2 flex items-center justify-center transition ${
                  fields.printerModel === m.id ? "border-brand-600 bg-brand-600" : "border-slate-300 dark:border-gray-600"
                }`}>
                  {fields.printerModel === m.id && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                </div>
                <input type="radio" name="printerModel" className="sr-only"
                  checked={fields.printerModel === m.id}
                  onChange={() => set("printerModel", m.id)} />
                <span className="text-sm font-medium text-slate-700 dark:text-gray-200">{m.label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Instruções de contador — aparecem ao selecionar o modelo */}
        {selectedModel && (
          <div className="rounded-xl border border-blue-200 dark:border-blue-700/60 bg-blue-50 dark:bg-blue-900/15 px-4 py-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-blue-800 dark:text-blue-300">
              <Printer size={15} />
              Como imprimir o contador — {selectedModel.label}
            </div>
            <p className="text-xs text-blue-700 dark:text-blue-400">
              No painel da impressora, navegue pelo menu:
            </p>
            <div className="flex flex-wrap items-center gap-1">
              {selectedModel.steps.map((step, i) => (
                <span key={i} className="flex items-center gap-1">
                  <span className="rounded-md bg-blue-100 dark:bg-blue-800/50 px-2 py-0.5 text-xs font-semibold text-blue-800 dark:text-blue-200 whitespace-nowrap">
                    {step}
                  </span>
                  {i < selectedModel.steps.length - 1 && (
                    <ChevronRight size={12} className="text-blue-400 shrink-0" />
                  )}
                </span>
              ))}
            </div>
            <div className="flex items-start gap-2 pt-0.5 text-xs text-blue-700 dark:text-blue-400">
              <span className="shrink-0 text-base leading-none">📸</span>
              <span>
                Após abrir o chamado, salve o documento e tire um <strong>screenshot</strong> do relatório e envie pelo chat.
                Isso permite solicitar a quantidade certa de suprimentos à empresa responsável.
              </span>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (formType === "printer") return (
    <div className="space-y-3 pt-1">
      <div>
        <label className="field-label">Identificação da impressora *</label>
        <input
          className="field-input"
          placeholder="Ex: HP LaserJet Pro M404n — sala 203"
          value={fields.printerName || ""}
          onChange={(e) => set("printerName", e.target.value)}
        />
      </div>
      <div>
        <label className="field-label">Bloco / localização *</label>
        <input
          className="field-input"
          placeholder="Ex: Bloco A, 2º andar"
          value={fields.block || ""}
          onChange={(e) => set("block", e.target.value)}
        />
      </div>
    </div>
  );

  if (formType === "net_user_create") return (
    <div className="space-y-3 pt-1">
      <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 px-4 py-3 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
        <ShieldCheck size={14} className="shrink-0 mt-0.5" />
        <span>Este chamado será enviado para <strong>aprovação do seu Chefe de Setor</strong> antes de ser processado pela GTI.</span>
      </div>
      <div>
        <label className="field-label">Nome completo *</label>
        <input className="field-input" placeholder="Nome completo" value={fields.nome || ""} onChange={(e) => set("nome", e.target.value)} />
      </div>
      <div>
        <label className="field-label">CPF *</label>
        <input className="field-input" placeholder="000.000.000-00" value={fields.cpf || ""} onChange={(e) => set("cpf", e.target.value)} />
      </div>
      <div>
        <label className="field-label">E-mail</label>
        <input className="field-input" type="email" placeholder="usuario@gma il.com" value={fields.email || ""} onChange={(e) => set("email", e.target.value)} />
      </div>
      <div>
        <label className="field-label">Setor *</label>
        <DeptSelect
          value={fields.setorId || null}
          onChange={(id) => {
            const dept = departments.find((d) => d.id === id);
            setFields((prev) => ({ ...prev, setorId: id, setorName: dept?.name || "" }));
          }}
          departments={departments}
          placeholder="Selecione o setor..."
        />
      </div>
      <div>
        <label className="field-label">Cargo / Função *</label>
        <input className="field-input" placeholder="Ex: Analista, Assistente..." value={fields.cargo || ""} onChange={(e) => set("cargo", e.target.value)} />
      </div>
    </div>
  );

  if (formType === "net_user_delete") return (
    <div className="space-y-3 pt-1">
      <div>
        <label className="field-label">CPF do usuário a ser excluído *</label>
        <input className="field-input" placeholder="000.000.000-00" value={fields.cpf || ""} onChange={(e) => set("cpf", e.target.value)} />
      </div>
      <div>
        <label className="field-label">Setor do usuário *</label>
        <DeptSelect
          value={fields.setorId || null}
          onChange={(id) => {
            const dept = departments.find((d) => d.id === id);
            setFields((prev) => ({ ...prev, setorId: id, setorName: dept?.name || "" }));
          }}
          departments={departments}
          placeholder="Selecione o setor..."
        />
      </div>
      <div>
        <label className="field-label">Observações</label>
        <textarea rows={2} className="field-input resize-none" placeholder="Informações adicionais..." value={fields.obs || ""} onChange={(e) => set("obs", e.target.value)} />
      </div>
    </div>
  );

  if (formType === "net_password_reset") return (
    <div className="space-y-3 pt-1">
      <div>
        <label className="field-label">Nome do usuário *</label>
        <input className="field-input" placeholder="Nome completo" value={fields.nome || ""} onChange={(e) => set("nome", e.target.value)} />
      </div>
      <div>
        <label className="field-label">CPF *</label>
        <input className="field-input" placeholder="000.000.000-00" value={fields.cpf || ""} onChange={(e) => set("cpf", e.target.value)} />
      </div>
      <div>
        <label className="field-label">Setor *</label>
        <DeptSelect
          value={fields.setorId || null}
          onChange={(id) => {
            const dept = departments.find((d) => d.id === id);
            setFields((prev) => ({ ...prev, setorId: id, setorName: dept?.name || "" }));
          }}
          departments={departments}
          placeholder="Selecione o setor..."
        />
      </div>
    </div>
  );

  if (formType === "siged_user_create") return (
    <div className="space-y-3 pt-1">
      <div>
        <label className="field-label">Nome completo *</label>
        <input className="field-input" placeholder="Nome completo" value={fields.nome || ""} onChange={(e) => set("nome", e.target.value)} />
      </div>
      <div>
        <label className="field-label">CPF *</label>
        <input className="field-input" placeholder="000.000.000-00" value={fields.cpf || ""} onChange={(e) => set("cpf", e.target.value)} />
      </div>
      <div>
        <label className="field-label">E-mail</label>
        <input className="field-input" type="email" placeholder="usuario@orgao.gov.br" value={fields.email || ""} onChange={(e) => set("email", e.target.value)} />
      </div>
      <div>
        <label className="field-label">Matrícula</label>
        <input className="field-input" placeholder="Ex: 123456" value={fields.matricula || ""} onChange={(e) => set("matricula", e.target.value)} />
      </div>
    </div>
  );

  if (formType === "siged_sector_move") return (
    <div className="space-y-3 pt-1">
      <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 px-4 py-3 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
        <ShieldCheck size={14} className="shrink-0 mt-0.5" />
        <span>Esta solicitação requer aprovação dos <strong>Chefes dos dois setores envolvidos</strong> antes de ser processada.</span>
      </div>
      <div>
        <label className="field-label">CPF do usuário *</label>
        <input className="field-input" placeholder="000.000.000-00" value={fields.cpf || ""} onChange={(e) => set("cpf", e.target.value)} />
      </div>
      <div>
        <label className="field-label">Setor de destino *</label>
        <DeptSelect
          value={fields.targetDeptId || null}
          onChange={(id) => {
            const dept = departments.find((d) => d.id === id);
            setFields((prev) => ({ ...prev, targetDeptId: id, targetDeptName: dept?.name || "" }));
          }}
          departments={departments}
          placeholder="Selecione o novo setor..."
        />
      </div>
      <div>
        <label className="field-label">Observações</label>
        <textarea rows={2} className="field-input resize-none" placeholder="Informações adicionais..." value={fields.obs || ""} onChange={(e) => set("obs", e.target.value)} />
      </div>
    </div>
  );

  if (formType === "siged_user_delete") return (
    <div className="space-y-3 pt-1">
      <div>
        <label className="field-label">CPF do usuário a ser excluído *</label>
        <input className="field-input" placeholder="000.000.000-00" value={fields.cpf || ""} onChange={(e) => set("cpf", e.target.value)} />
      </div>
      <div>
        <label className="field-label">Observações</label>
        <textarea rows={2} className="field-input resize-none" placeholder="Informações adicionais..." value={fields.obs || ""} onChange={(e) => set("obs", e.target.value)} />
      </div>
    </div>
  );

  if (formType === "freetext") return (
    <div className="pt-1">
      <label className="field-label">Descreva a solicitação *</label>
      <textarea
        rows={4}
        className="field-input resize-none"
        placeholder="Descreva com o máximo de detalhes..."
        value={fields.freetext || ""}
        onChange={(e) => set("freetext", e.target.value)}
        autoFocus
      />
      <p className={`mt-1 text-xs ${(fields.freetext?.length || 0) < 5 ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-gray-500"}`}>
        {(fields.freetext?.length || 0)} / mínimo 5 caracteres
      </p>
    </div>
  );

  return null; // formType === "none" ou não mapeado
}
