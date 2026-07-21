-- ── Múltiplos ativos por OS (WorkOrderAsset substitui WorkOrder.assetId único) ──────────

CREATE TABLE `WorkOrderAsset` (
  `id`          INT          NOT NULL AUTO_INCREMENT,
  `workOrderId` INT          NOT NULL,
  `assetId`     INT          NOT NULL,
  `createdAt`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `WorkOrderAsset_workOrderId_assetId_key` (`workOrderId`, `assetId`),
  KEY `WorkOrderAsset_assetId_idx` (`assetId`),
  CONSTRAINT `WorkOrderAsset_workOrderId_fkey` FOREIGN KEY (`workOrderId`) REFERENCES `WorkOrder` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `WorkOrderAsset_assetId_fkey` FOREIGN KEY (`assetId`) REFERENCES `Asset` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Migra os vínculos existentes antes de remover a coluna
INSERT INTO `WorkOrderAsset` (`workOrderId`, `assetId`)
SELECT `id`, `assetId` FROM `WorkOrder` WHERE `assetId` IS NOT NULL;

ALTER TABLE `WorkOrder` DROP FOREIGN KEY `WorkOrder_assetId_fkey`;
ALTER TABLE `WorkOrder` DROP INDEX `WorkOrder_assetId_idx`;
ALTER TABLE `WorkOrder` DROP COLUMN `assetId`;

-- ── Termo eletrônico de devolução (simétrico ao de recebimento) ────────────────────────

ALTER TABLE `WorkOrderType` ADD COLUMN `requiresReturnTerm` BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE `WorkOrderType` ADD COLUMN `assetStatusOnConclude` ENUM('ATIVO', 'INATIVO', 'MANUTENCAO', 'RECOLHIDO') NULL;

ALTER TABLE `WorkOrder` ADD COLUMN `returnRecipientId` INT NULL;
ALTER TABLE `WorkOrder` ADD COLUMN `returnTermStatus` ENUM('NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'NOT_REQUIRED';
ALTER TABLE `WorkOrder` ADD COLUMN `returnTermDecidedAt` DATETIME(3) NULL;
ALTER TABLE `WorkOrder` ADD COLUMN `returnPhoto` VARCHAR(191) NULL;
ALTER TABLE `WorkOrder` ADD COLUMN `relatedDeliveryOsId` INT NULL;
ALTER TABLE `WorkOrder` ADD COLUMN `termNumber` VARCHAR(191) NULL;

ALTER TABLE `WorkOrder` ADD CONSTRAINT `WorkOrder_returnRecipientId_fkey` FOREIGN KEY (`returnRecipientId`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `WorkOrder` ADD CONSTRAINT `WorkOrder_relatedDeliveryOsId_fkey` FOREIGN KEY (`relatedDeliveryOsId`) REFERENCES `WorkOrder` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX `WorkOrder_returnRecipientId_returnTermStatus_idx` ON `WorkOrder` (`returnRecipientId`, `returnTermStatus`);
CREATE INDEX `WorkOrder_relatedDeliveryOsId_idx` ON `WorkOrder` (`relatedDeliveryOsId`);
CREATE UNIQUE INDEX `WorkOrder_termNumber_key` ON `WorkOrder` (`termNumber`);

-- ── Numeração anual do Termo de Responsabilidade ────────────────────────────────────────

CREATE TABLE `TermCounter` (
  `year`  INT NOT NULL,
  `count` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`year`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
