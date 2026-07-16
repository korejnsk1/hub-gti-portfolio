ALTER TABLE `WorkOrderType` ADD COLUMN `requiresDeliveryTerm` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `WorkOrder` ADD COLUMN `recipientId` INT NULL;
ALTER TABLE `WorkOrder` ADD COLUMN `deliveryTermStatus` ENUM('NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'NOT_REQUIRED';
ALTER TABLE `WorkOrder` ADD COLUMN `deliveryTermDecidedAt` DATETIME(3) NULL;
ALTER TABLE `WorkOrder` ADD COLUMN `deliveryPhoto` VARCHAR(191) NULL;

ALTER TABLE `WorkOrder` ADD CONSTRAINT `WorkOrder_recipientId_fkey` FOREIGN KEY (`recipientId`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX `WorkOrder_recipientId_deliveryTermStatus_idx` ON `WorkOrder` (`recipientId`, `deliveryTermStatus`);
