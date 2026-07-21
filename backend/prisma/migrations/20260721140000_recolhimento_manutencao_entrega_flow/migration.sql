-- ── Remove o "termo de devolução" e a numeração formal do Termo de Responsabilidade ─────
-- O fluxo real é Recolhimento → Manutenção → Entrega, não Entrega → Devolução (empréstimo).

ALTER TABLE `WorkOrder` DROP FOREIGN KEY `WorkOrder_returnRecipientId_fkey`;
ALTER TABLE `WorkOrder` DROP FOREIGN KEY `WorkOrder_relatedDeliveryOsId_fkey`;
ALTER TABLE `WorkOrder` DROP INDEX `WorkOrder_returnRecipientId_returnTermStatus_idx`;
ALTER TABLE `WorkOrder` DROP INDEX `WorkOrder_relatedDeliveryOsId_idx`;
ALTER TABLE `WorkOrder` DROP INDEX `WorkOrder_termNumber_key`;

ALTER TABLE `WorkOrder` DROP COLUMN `returnRecipientId`;
ALTER TABLE `WorkOrder` DROP COLUMN `returnTermStatus`;
ALTER TABLE `WorkOrder` DROP COLUMN `returnTermDecidedAt`;
ALTER TABLE `WorkOrder` DROP COLUMN `returnPhoto`;
ALTER TABLE `WorkOrder` DROP COLUMN `relatedDeliveryOsId`;
ALTER TABLE `WorkOrder` DROP COLUMN `termNumber`;

ALTER TABLE `WorkOrderType` DROP COLUMN `requiresReturnTerm`;

DROP TABLE `TermCounter`;

-- ── Retirada por alguém sem cadastro (motorista/terceiro) — dados preenchidos pelo técnico
-- ao confirmar a retirada assinada em papel ──────────────────────────────────────────────

ALTER TABLE `WorkOrder` ADD COLUMN `guestRecipientName` VARCHAR(191) NULL;
ALTER TABLE `WorkOrder` ADD COLUMN `guestRecipientSetor` VARCHAR(191) NULL;
ALTER TABLE `WorkOrder` ADD COLUMN `guestRecipientContact` VARCHAR(191) NULL;

-- ── Rótulo customizado da seção de autorização por tipo de OS ───────────────────────────

ALTER TABLE `WorkOrderType` ADD COLUMN `authorizationLabel` VARCHAR(191) NULL;
