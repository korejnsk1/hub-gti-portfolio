ALTER TABLE `Asset` MODIFY COLUMN `cpu` VARCHAR(191) NULL;
ALTER TABLE `Asset` MODIFY COLUMN `ram` VARCHAR(191) NULL;
ALTER TABLE `Asset` MODIFY COLUMN `storage` VARCHAR(191) NULL;
ALTER TABLE `Asset` MODIFY COLUMN `operatingSystem` VARCHAR(191) NULL;

ALTER TABLE `Asset` ADD COLUMN `assignedUserId` INT NULL;
ALTER TABLE `Asset` ADD COLUMN `ticketId` INT NULL;
ALTER TABLE `Asset` ADD COLUMN `inventoryItemId` INT NULL;

ALTER TABLE `Asset` ADD CONSTRAINT `Asset_assignedUserId_fkey` FOREIGN KEY (`assignedUserId`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `Asset` ADD CONSTRAINT `Asset_ticketId_fkey` FOREIGN KEY (`ticketId`) REFERENCES `Ticket` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `Asset` ADD CONSTRAINT `Asset_inventoryItemId_fkey` FOREIGN KEY (`inventoryItemId`) REFERENCES `InventoryItem` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX `Asset_assignedUserId_idx` ON `Asset` (`assignedUserId`);
CREATE INDEX `Asset_ticketId_idx` ON `Asset` (`ticketId`);
CREATE INDEX `Asset_inventoryItemId_idx` ON `Asset` (`inventoryItemId`);

ALTER TABLE `InventoryMovement` ADD COLUMN `ticketId` INT NULL;
ALTER TABLE `InventoryMovement` ADD COLUMN `deliveredToId` INT NULL;

ALTER TABLE `InventoryMovement` ADD CONSTRAINT `InventoryMovement_ticketId_fkey` FOREIGN KEY (`ticketId`) REFERENCES `Ticket` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `InventoryMovement` ADD CONSTRAINT `InventoryMovement_deliveredToId_fkey` FOREIGN KEY (`deliveredToId`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX `InventoryMovement_ticketId_idx` ON `InventoryMovement` (`ticketId`);
CREATE INDEX `InventoryMovement_deliveredToId_idx` ON `InventoryMovement` (`deliveredToId`);
