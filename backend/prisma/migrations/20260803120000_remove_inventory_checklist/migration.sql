-- ── Rastreabilidade de movimentação de estoque por OS ───────────────────────────────────

ALTER TABLE `InventoryMovement` ADD COLUMN `workOrderId` INT NULL;
ALTER TABLE `InventoryMovement` ADD CONSTRAINT `InventoryMovement_workOrderId_fkey` FOREIGN KEY (`workOrderId`) REFERENCES `WorkOrder` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX `InventoryMovement_workOrderId_idx` ON `InventoryMovement` (`workOrderId`);

-- ── Remoção do módulo de Checklist (substituído pela saída de Estoque direto na OS) ─────

ALTER TABLE `WorkOrder` DROP FOREIGN KEY `WorkOrder_checklistId_fkey`;
ALTER TABLE `WorkOrder` DROP INDEX `WorkOrder_checklistId_key`;
ALTER TABLE `WorkOrder` DROP COLUMN `checklistId`;

DROP TABLE `InventoryChecklistItem`;
DROP TABLE `InventoryChecklist`;
