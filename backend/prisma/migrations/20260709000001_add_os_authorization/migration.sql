ALTER TABLE `WorkOrderType` ADD COLUMN `requiresRecipientAuth` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `WorkOrder` ADD COLUMN `authorizerId` INT NULL;
ALTER TABLE `WorkOrder` ADD COLUMN `authorizationStatus` ENUM('NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'NOT_REQUIRED';
ALTER TABLE `WorkOrder` ADD COLUMN `authorizationNote` TEXT NULL;
ALTER TABLE `WorkOrder` ADD COLUMN `authorizationDecidedAt` DATETIME(3) NULL;

ALTER TABLE `WorkOrder` ADD CONSTRAINT `WorkOrder_authorizerId_fkey` FOREIGN KEY (`authorizerId`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX `WorkOrder_authorizerId_authorizationStatus_idx` ON `WorkOrder` (`authorizerId`, `authorizationStatus`);
