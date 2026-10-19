// Rótulos das ações do log de auditoria (usados na tela de Auditoria e nos relatórios)
export const ACTION_LABELS = {
  // Segurança
  PASSWORD_RESET_REQUEST: "Redefinição solicitada",
  PASSWORD_RESET:         "Senha redefinida",
  WHATSAPP_RESET_NOTIFY:  "Acesso enviado por WhatsApp",
  LOGIN_BLOCKED:          "Bloqueio por excesso de tentativas",
  LOGIN_UNBLOCKED:        "Desbloqueio manual",
  // Usuários
  UPDATE_USER:            "Usuário atualizado",
  DELETE_USER:            "Usuário excluído",
  // Perfil (alterações feitas pelo próprio usuário)
  PROFILE_UPDATE:               "Perfil: dados alterados",
  PROFILE_PHOTO_UPDATE:         "Perfil: foto definida",
  PROFILE_PHOTO_REMOVE:         "Perfil: foto removida",
  PROFILE_PASSWORD_CHANGE:      "Perfil: senha alterada",
  PROFILE_NOTIFICATIONS_UPDATE: "Perfil: avisos alterados",
  PROFILE_SOUND_UPDATE:         "Perfil: áudio enviado",
  PROFILE_SOUND_REMOVE:         "Perfil: áudio removido",
  // Chamados
  CREATE_TICKET:          "Chamado criado",
  DELETE_TICKET:          "Chamado excluído",
  TRANSITION:             "Transição de status",
  ASSIGN:                 "Atribuição de técnico",
  REOPEN:                 "Chamado reaberto",
  WHATSAPP_POKE:          "Solicitante cutucado (WhatsApp)",
  // Inventário
  INVENTORY_CREATE:       "Item criado",
  INVENTORY_UPDATE:       "Item atualizado",
  INVENTORY_DELETE:       "Item excluído",
  INVENTORY_UNIT_CREATE:  "Unidade criada",
  INVENTORY_UNIT_DELETE:  "Unidade excluída",
  // Checklist
  CHECKLIST_CREATE:       "Checklist criado",
  CHECKLIST_APPROVE:      "Checklist aprovado",
  CHECKLIST_RETURN:       "Checklist devolvido",
  // Webhooks de OS
  OS_WEBHOOK_CREATE:      "Webhook criado",
  OS_WEBHOOK_UPDATE:      "Webhook atualizado",
  OS_WEBHOOK_DELETE:      "Webhook excluído",
  OS_WEBHOOK_TRIGGER:     "Webhook disparado",
};
