// Modelos de impressora e instruções de contador para cada um
export const PRINTER_COUNTER_MODELS = [
  {
    id:    "SAMSUNG_M4080FX",
    label: "Samsung M4080FX",
    steps: ["CONFIG. DA MAQ", "OUTROS", "RELATORIO", "SISTEMA", "CONTS USO", "IMPRIMIR"],
  },
  {
    id:    "KYOCERA",
    label: "Kyocera",
    steps: ["MENU DE SISTEMAS", "RELATORIOS", "IMPRESSÃO DE RELATÓRIOS", "PÁGINA DE STATUS", "OK"],
  },
  {
    id:    "HP",
    label: "HP",
    steps: ["RELATÓRIO", "PÁGINA DE CONFIGURAÇÃO/DE ESTADO", "PÁGINA DE UTILIZAÇÃO", "IMPRIMIR"],
  },
];

// Subcategorias que têm campos extras (valor = tipo de formulário)
export const EXTRA_FORM_TYPE = {
  // Impressoras genéricas: nome + bloco
  PRINTER_NOT_VISIBLE: "printer",
  PRINTER_OFFLINE:     "printer",
  PRINTER_NO_PRINT:    "printer",
  PRINTER_PAPER_JAM:   "printer",
  // Impressoras que precisam do contador: nome + bloco + modelo + instruções
  PRINTER_NO_PAPER: "printer_counter",
  PRINTER_TONER:    "printer_counter",
  // Rede/Servidor
  NETSERVER_USER_CREATE:    "net_user_create",
  NETSERVER_USER_DELETE:    "net_user_delete",
  NETSERVER_PASSWORD_RESET: "net_password_reset",
  NETSERVER_USER_UPDATE:    "freetext",
  NETSERVER_FOLDER_CREATE:  "freetext",
  NETSERVER_FOLDER_MAP:     "freetext",
  NETSERVER_VPN:            "freetext",
  NETSERVER_TRUST_FAIL:     "none",
  // SIGED
  SIGED_USER_CREATE:    "siged_user_create",
  SIGED_SECTOR_MOVE:    "siged_sector_move",
  SIGED_USER_DELETE:    "siged_user_delete",
  SIGED_PASSWORD_RESET: "freetext",
  SIGED_SECTOR_CREATE:  "freetext",
  // Computador / Internet (descri livre só para "Outro")
  HARDWARE_OTHER: "freetext",
};

export const PERSONAL_DATA_FORMS = new Set(["net_user_create", "net_user_delete", "net_password_reset", "siged_user_create", "siged_sector_move", "siged_user_delete"]);

// ── Valida se os campos extras estão preenchidos ─────────────────────────────
export function isExtraValid(formType, fields) {
  if (!formType || formType === "none") return true;
  if (formType === "printer")         return !!(fields.printerName?.trim() && fields.block?.trim());
  if (formType === "printer_counter") return !!(fields.block?.trim() && fields.printerModel);
  if (formType === "net_user_create")   return !!(fields.nome?.trim() && fields.cpf?.trim() && fields.setorId && fields.cargo?.trim());
  if (formType === "siged_user_create") return !!(fields.nome?.trim() && fields.cpf?.trim());
  if (formType === "net_user_delete")  return !!(fields.cpf?.trim() && fields.setorId);
  if (formType === "net_password_reset") return !!(fields.nome?.trim() && fields.cpf?.trim() && fields.setorId);
  if (formType === "siged_sector_move")  return !!(fields.cpf?.trim() && fields.targetDeptId);
  if (formType === "siged_user_delete")  return !!(fields.cpf?.trim());
  if (formType === "freetext")           return (fields.freetext?.trim().length || 0) >= 5;
  if (formType === "custom")            return true; // validação feita em canSubmit com parsedCustomFields
  if (formType === "whatsapp_print")    return true;
  return true;
}

// ── Constrói freeTextDescription e extraData a partir dos campos ──────────────
export function buildPayload(formType, fields) {
  let freeTextDescription = null;
  let extraData           = null;

  if (formType === "printer") {
    freeTextDescription = `Impressora: ${fields.printerName}\nBloco: ${fields.block}`;
    extraData = { printerName: fields.printerName, block: fields.block };
  } else if (formType === "printer_counter") {
    const modelLabel = PRINTER_COUNTER_MODELS.find((m) => m.id === fields.printerModel)?.label || fields.printerModel;
    freeTextDescription = `Bloco: ${fields.block}\nModelo: ${modelLabel}`;
    extraData = {
      block:             fields.block,
      printerModel:      fields.printerModel,
      printerModelLabel: modelLabel,
    };
  } else if (formType === "net_user_create") {
    const systems = (fields.systems || []).join(", ");
    freeTextDescription = `Nome: ${fields.nome}\nCPF: ${fields.cpf}\nE-mail: ${fields.email || "—"}\nSetor: ${fields.setorName}\nCargo: ${fields.cargo}${systems ? `\nSistemas: ${systems}` : ""}`;
    extraData = { systems: fields.systems || [] };
  } else if (formType === "siged_user_create") {
    freeTextDescription = `Nome: ${fields.nome}\nCPF: ${fields.cpf}${fields.email ? `\nE-mail: ${fields.email}` : ""}${fields.matricula ? `\nMatrícula: ${fields.matricula}` : ""}`;
  } else if (formType === "net_user_delete") {
    freeTextDescription = `CPF: ${fields.cpf}\nSetor: ${fields.setorName}${fields.obs ? `\nObservações: ${fields.obs}` : ""}`;
  } else if (formType === "net_password_reset") {
    freeTextDescription = `Nome: ${fields.nome}\nCPF: ${fields.cpf}\nSetor: ${fields.setorName}`;
  } else if (formType === "siged_sector_move") {
    freeTextDescription = `CPF: ${fields.cpf}\nSetor de destino: ${fields.targetDeptName}${fields.obs ? `\nObservações: ${fields.obs}` : ""}`;
    extraData = { targetDeptId: fields.targetDeptId, targetDeptName: fields.targetDeptName };
  } else if (formType === "siged_user_delete") {
    freeTextDescription = `CPF: ${fields.cpf}${fields.obs ? `\nObservações: ${fields.obs}` : ""}`;
  } else if (formType === "freetext") {
    freeTextDescription = fields.freetext?.trim() || null;
  } else if (formType === "whatsapp_print") {
    freeTextDescription = "Envio de arquivo para impressão via WhatsApp.";
  }

  return { freeTextDescription, extraData };
}
