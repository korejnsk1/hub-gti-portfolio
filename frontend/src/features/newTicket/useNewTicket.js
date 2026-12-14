import { useEffect, useMemo, useState } from "react";
import { DEFAULT_BLOCK_MESSAGE, findBlockingRule } from "./textBlockRules";
import { api } from "../../lib/api";
import { EXTRA_FORM_TYPE, PERSONAL_DATA_FORMS, buildPayload, isExtraValid } from "./forms";

// Estado e regras do "Abrir chamado": categorias e setores, a escolha em duas etapas (categoria →
// detalhes), os campos de cada tipo de formulário, o aviso de chamados parecidos em aberto e o envio.
// O servidor valida tudo de novo; aqui só se decide quando o botão libera e o que vai no pedido.

const EMPTY_BENEFICIARY = { name: "", matricula: "", email: "", telefone: "", dept: "", deptId: null };
const parseJson = (raw, fallback) => { try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; } };

export default function useNewTicket() {
  const [categories, setCategories] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [form, setForm] = useState({ categoryId: null, subcategoryId: null, anyDeskCode: "", freeTextDescription: "" });
  const [extraFields, setExtraFields] = useState({});
  const [dataConfirmed, setDataConfirmed] = useState(false);
  const [forOther, setForOther] = useState(false);
  const [beneficiary, setBeneficiary] = useState(EMPTY_BENEFICIARY);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState(null);
  const [linkedOsType, setLinkedOsType] = useState(null);
  const [osPreFill, setOsPreFill] = useState({ problema: "", formData: {} });
  const [similar, setSimilar] = useState([]);

  useEffect(() => {
    api.get("/categories").then((r) => setCategories(r.data));
    api.get("/departments").then((r) => setDepartments(r.data)).catch(() => {});
  }, []);

  const category = categories.find((c) => c.id === form.categoryId);
  const isRemote = category?.code === "REMOTE";
  const subcategory = category?.subcategories?.find((s) => s.id === form.subcategoryId);
  const subCode = subcategory?.code;
  const catTips = category?.n1Tips ? parseJson(category.n1Tips, []) : [];
  // O formType do banco tem prioridade sobre o mapeamento estático
  const formType = subcategory?.formType || (subCode ? (EXTRA_FORM_TYPE[subCode] ?? null) : null);
  const subTips = subcategory?.n1Tips ? parseJson(subcategory.n1Tips, []) : [];
  const requiresApproval = subcategory?.requiresApproval ?? false;
  // Campo livre configurado na subcategoria (só aparece quando não há outro tipo de formulário)
  const subcatHasFreeText = !!(subcategory?.allowsFreeText && (!formType || formType === "none"));
  const customFields = useMemo(
    () => (formType === "custom" && subcategory?.customFields ? parseJson(subcategory.customFields, []) : []),
    [formType, subcategory?.customFields],
  );
  const step = category ? 2 : 1;

  // Tipo de OS ligado à subcategoria (solicitação de evento)
  useEffect(() => {
    const id = subcategory?.linkedOsTypeId;
    if (!id) { setLinkedOsType(null); return; }
    api.get("/work-order-types")
      .then((r) => setLinkedOsType((r.data ?? []).find((t) => t.id === id) ?? null))
      .catch(() => setLinkedOsType(null));
  }, [subcategory?.linkedOsTypeId]);

  // Chamados do próprio usuário ainda em andamento na mesma categoria/subcategoria: aviso de possível
  // duplicidade (só informativo). Para chamado aberto para outra pessoa, compara com o mesmo
  // beneficiário e só dispara depois de o nome ter 3+ letras.
  const beneficiaryKey = forOther ? beneficiary.name.trim() : "";
  const similarCategory = !!category && (isRemote || !!category.allowsFreeText);
  const similarEnabled = !!category && (similarCategory || !!form.subcategoryId) && (!forOther || beneficiaryKey.length >= 3);
  useEffect(() => {
    if (!similarEnabled) { setSimilar([]); return undefined; }
    let alive = true;
    const t = setTimeout(() => {
      api.get("/tickets/similar-open", {
        params: {
          categoryId: form.categoryId,
          subcategoryId: similarCategory ? undefined : form.subcategoryId || undefined,
          beneficiaryName: beneficiaryKey || undefined,
        },
      })
        .then((r) => { if (alive) setSimilar(r.data ?? []); })
        .catch(() => { if (alive) setSimilar([]); });
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [similarEnabled, similarCategory, form.categoryId, form.subcategoryId, beneficiaryKey]);

  function selectCategory(id) {
    setForm((f) => ({ ...f, categoryId: id, subcategoryId: null, anyDeskCode: "" }));
    setForOther(false);
    setBeneficiary(EMPTY_BENEFICIARY);
  }

  // Trocar de subcategoria zera os campos extras
  function selectSub(subId) {
    setForm((f) => ({ ...f, subcategoryId: subId, freeTextDescription: "" }));
    setExtraFields({});
    setOsPreFill({ problema: "", formData: {} });
    setDataConfirmed(false);
  }

  const toggleForOther = () => { setForOther((v) => !v); setBeneficiary(EMPTY_BENEFICIARY); };

  // Regras de bloqueio por texto da subcategoria (configuradas no painel de Categorias)
  let blockedRule = null;
  if (subcategory?.blockRules && !isRemote && !category?.allowsFreeText) {
    try { blockedRule = findBlockingRule(subcategory.blockRules, buildBody().freeTextDescription); } catch { blockedRule = null; }
  }
  const blockMessage = blockedRule ? (blockedRule.message || DEFAULT_BLOCK_MESSAGE) : "";

  function canSubmit() {
    if (blockedRule) return false;
    if (forOther && (!beneficiary.name.trim() || !beneficiary.deptId)) return false;
    if (isRemote) return form.anyDeskCode.trim().length >= 3 && form.freeTextDescription.trim().length >= 5;
    if (category?.allowsFreeText) return form.freeTextDescription.trim().length >= 5;
    if (!form.subcategoryId) return false;
    // Solicitação de evento: exige os dados da OS
    if (subcategory?.linkedOsTypeId) {
      if (!osPreFill.problema.trim()) return false;
      const missing = (linkedOsType?.fields ?? []).filter((f) => f.required && !String(osPreFill.formData[f.key] ?? "").trim());
      return missing.length === 0;
    }
    if (subcatHasFreeText) return (extraFields.subcatFreetext?.trim().length || 0) >= 5;
    if (formType === "custom") {
      return customFields.filter((f) => f.required).every((f) => {
        const val = extraFields[`custom_${f.key}`];
        if (Array.isArray(val)) return val.length > 0 && val.every((i) => i.itemId && Number(i.quantity) > 0);
        if (val && typeof val === "object") return !!val.itemId && Number(val.quantity) > 0;
        return val !== undefined && String(val).trim().length > 0;
      });
    }
    if (PERSONAL_DATA_FORMS.has(formType) && !dataConfirmed) return false;
    return isExtraValid(formType, extraFields);
  }

  // Monta o corpo do POST /tickets. Também usado para verificar as regras de bloqueio da
  // subcategoria sobre exatamente a mesma descrição que o servidor vai receber.
  function buildBody() {
    const payload = {
      categoryId: form.categoryId,
      subcategoryId: (category?.allowsFreeText || isRemote) ? null : form.subcategoryId,
      anyDeskCode: isRemote ? form.anyDeskCode.trim() : null,
    };

    if (isRemote) {
      payload.freeTextDescription = form.freeTextDescription?.trim() || null;
    } else if (subcategory?.linkedOsTypeId) {
      // Evento: os dados da OS vão em extraData.osPreFill; a descrição vira o problema
      payload.freeTextDescription = osPreFill.problema.trim() || null;
      payload.extraData = { osPreFill: { problema: osPreFill.problema.trim(), formData: osPreFill.formData } };
    } else if (category?.allowsFreeText) {
      payload.freeTextDescription = form.freeTextDescription?.trim() || null;
    } else if (subcatHasFreeText) {
      payload.freeTextDescription = extraFields.subcatFreetext?.trim() || null;
    } else if (formType === "custom") {
      const fmt = (i) => `${i.itemName} (Quantidade: ${i.quantity} ${i.unitMeasure || ""})`.trim();
      const lines = customFields.map((f) => {
        const val = extraFields[`custom_${f.key}`];
        if (Array.isArray(val) && val.length > 0 && val[0]?.__type === "inventory_item") return `${f.label}:\n${val.map((i) => `  • ${fmt(i)}`).join("\n")}`;
        if (val && typeof val === "object" && val.__type === "inventory_item") return `${f.label}: ${fmt(val)}`;
        return `${f.label}: ${val ?? ""}`;
      }).filter(Boolean);
      payload.freeTextDescription = lines.join("\n") || null;
      payload.extraData = Object.fromEntries(customFields.map((f) => {
        const val = extraFields[`custom_${f.key}`];
        return [f.key, val && typeof val === "object" ? val : (val ?? "")];
      }));
    } else if (formType) {
      const built = buildPayload(formType, extraFields);
      payload.freeTextDescription = built.freeTextDescription;
      payload.extraData = built.extraData;
    }

    if (forOther && beneficiary.name.trim()) {
      payload.beneficiaryName = beneficiary.name.trim();
      payload.beneficiaryMatricula = beneficiary.matricula.trim() || null;
      payload.beneficiaryEmail = beneficiary.email.trim() || null;
      payload.beneficiaryDept = beneficiary.dept || null;
    }
    return payload;
  }

  async function submit() {
    setError("");
    setSubmitting(true);
    try {
      const payload = buildBody();
      const { data } = await api.post("/tickets", payload);
      setCreated({
        ticketNumber: data.ticketNumber,
        trackToken: data.trackToken,
        isRemote,
        approvalStatus: data.approvalStatus,
        isPrinterCounter: formType === "printer_counter",
        printerModel: formType === "printer_counter" ? extraFields.printerModel : null,
        subcategoryCode: subCode || null,
        isWhatsappPrint: formType === "whatsapp_print",
        wppPhone: formType === "whatsapp_print" ? (subcategory?.freeTextLabel?.replace(/\D/g, "") || "") : null,
      });
    } catch (e) {
      setError(e.response?.data?.error || "Falha ao abrir chamado");
    } finally {
      setSubmitting(false);
    }
  }

  return {
    categories, departments, form, setForm, extraFields, setExtraFields, dataConfirmed, setDataConfirmed,
    forOther, toggleForOther, beneficiary, setBeneficiary, error, submitting, created,
    linkedOsType, osPreFill, setOsPreFill, similar,
    category, isRemote, subcategory, formType, catTips, subTips, requiresApproval, subcatHasFreeText, customFields, step,
    selectCategory, selectSub, canSubmit, submit,
    blockMessage,
  };
}