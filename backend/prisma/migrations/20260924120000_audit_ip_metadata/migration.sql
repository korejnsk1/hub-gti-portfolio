-- Auditoria: IP de quem executou a ação e dados estruturados do evento (pessoas envolvidas,
-- IPs e horários de redefinição de senha, contas tentadas num bloqueio de login).
ALTER TABLE `AuditLog`
  ADD COLUMN `ip` VARCHAR(45) NULL,
  ADD COLUMN `metadata` JSON NULL;

-- IP de quem pediu a redefinição pelo formulário público, exibido na auditoria ao resolver
ALTER TABLE `PasswordResetRequest` ADD COLUMN `requestIp` VARCHAR(45) NULL;
