-- Canal WhatsApp nas preferências de notificação (Perfil → Receber notificações). Guarda só a
-- escolha do usuário: o envio por webhook/WAHA ainda não existe. Padrão desligado.
ALTER TABLE `User` ADD COLUMN `notifyWhatsapp` BOOLEAN NOT NULL DEFAULT false;
