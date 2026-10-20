// Montagem de um módulo no assistente (Configurações › Módulos › Novo módulo): a configuração que a
// pré-visualização usa antes de o módulo existir, montada do modelo escolhido ou do módulo copiado.
// Os IDs são fictícios — nada disso vai para o servidor.

export const START_COPY = "copy";

const DEFAULT_SETTINGS = {
  catalogLabel: "Catálogo", itemLabel: "item", catalogTitle: "", notice: "",
  contact: { label: "", phone: "" }, flagPresets: [],
};

const identitySettings = (identity) => ({ icon: identity.icon, color: identity.color });

// Configuração no formato de GET /sectors/:code/config a partir de um modelo de GET /sectors/templates
export function configFromTemplate(identity, template) {
  let typeId = 0;
  const categories = template.categories.map((c, i) => ({ id: i + 1, name: c.name, description: c.description ?? null, active: true, sortOrder: i }));
  const types = template.categories.flatMap((c, i) => (c.types ?? []).map((t) => ({
    id: 1000 + (typeId++), categoryId: i + 1, name: t.name, specs: t.specs ?? null, instructions: t.instructions ?? null,
    fields: t.fields ?? [], photo: null, gallery: [], active: true, sortOrder: typeId,
    slaHours: t.slaHours ?? null, priority: t.priority ?? "MEDIUM", defaultAssigneeId: null,
    requiresApproval: !!t.requiresApproval, dualApproval: !!t.dualApproval,
  })));
  return {
    code: "PREVIA", prefix: identity.prefix, name: identity.name.trim() || "Novo módulo", description: identity.description.trim() || null,
    statuses: template.statuses, formFields: template.formFields,
    settings: { ...DEFAULT_SETTINGS, ...template.settings, ...identitySettings(identity) },
    categories, types, tags: template.tags ?? [], access: {},
  };
}

// A cópia não leva fotos (os arquivos são do módulo original), então a prévia também não as mostra
export function configFromSector(identity, source) {
  return {
    ...source, code: "PREVIA", prefix: identity.prefix,
    name: identity.name.trim() || "Novo módulo", description: identity.description.trim() || null,
    settings: { ...source.settings, ...identitySettings(identity) },
    types: source.types.map((t) => ({ ...t, photo: null, gallery: [] })),
    formFields: (source.formFields ?? []).filter((f) => !f.archived),
  };
}

// Números do ponto de partida, para o resumo ao lado da escolha
export function startSummary(config) {
  if (!config) return null;
  const generalFields = (config.formFields ?? []).filter((f) => !f.archived);
  return {
    statuses: config.statuses ?? [],
    fields: generalFields,
    categories: config.categories ?? [],
    types: config.types ?? [],
    tags: config.tags ?? [],
    approval: (config.types ?? []).some((t) => t.requiresApproval),
  };
}

// "Assessoria Jurídica" → código ASSESSORIA_JURIDICA e prefixo ASS (sem acentos; o código vai na URL)
export function slug(text, max) {
  return String(text || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "")
    .slice(0, max);
}
export const prefixFrom = (name) => slug(name, 20).replace(/_/g, "").slice(0, 3);
