-- Preferências de notificação por usuário (Perfil → Receber notificações). Padrão ligado para
-- manter o comportamento atual de quem já usa o sistema. Um único ALTER para não deixar a
-- migration aplicada pela metade.
ALTER TABLE `User`
  ADD COLUMN `notifyNewTickets` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `notifyPasswordReset` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `notifyTicketMessages` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `notifyTicketStatus` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `notifyApprovals` BOOLEAN NOT NULL DEFAULT true;
