-- Sessões revogáveis (tokenVersion no JWT) e senha provisória com validade.

ALTER TABLE `User` ADD COLUMN `tempPasswordExpiresAt` DATETIME(3) NULL;
ALTER TABLE `User` ADD COLUMN `tokenVersion` INTEGER NOT NULL DEFAULT 0;

-- Quem ainda está com a senha padrão antiga (Troque@123) tem 24 h para trocar
UPDATE `User` SET `tempPasswordExpiresAt` = DATE_ADD(NOW(3), INTERVAL 1 DAY) WHERE `mustChangePassword` = 1;
