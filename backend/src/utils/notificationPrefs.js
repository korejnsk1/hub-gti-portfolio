// Preferências de notificação do usuário (Perfil → Receber notificações). Valem tanto para o
// push quanto para os avisos do navegador disparados pelo Socket.io. Chave usada na API e no
// frontend → coluna correspondente em User.
export const NOTIFICATION_PREFS = {
  newTickets:     "notifyNewTickets",
  passwordReset:  "notifyPasswordReset",
  ticketMessages: "notifyTicketMessages",
  ticketStatus:   "notifyTicketStatus",
  approvals:      "notifyApprovals",
  sla:            "notifySla",
  whatsapp:       "notifyWhatsapp",
};

// Só o WhatsApp começa desligado: é um canal novo, sem envio implementado ainda. As demais
// categorias vêm ligadas para manter o comportamento de quem já usa o sistema.
const DEFAULT_OFF = new Set(["whatsapp"]);

export function formatNotificationPrefs(user) {
  return Object.fromEntries(
    Object.entries(NOTIFICATION_PREFS).map(([key, column]) => [
      key,
      DEFAULT_OFF.has(key) ? user[column] === true : user[column] !== false,
    ]),
  );
}
