-- Itens do estoque vinculados a OS de Evento (empréstimo temporário, com devolução)

-- CreateTable
CREATE TABLE `WorkOrderInventoryItem` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `workOrderId` INTEGER NOT NULL,
    `inventoryItemId` INTEGER NOT NULL,
    `quantity` INTEGER NOT NULL,
    `addedById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `removedAt` DATETIME(3) NULL,
    `removedById` INTEGER NULL,
    `returnedAt` DATETIME(3) NULL,
    `returned` BOOLEAN NULL,
    `returnedQuantity` INTEGER NULL,
    `returnNote` TEXT NULL,
    `returnEventId` INTEGER NULL,

    INDEX `WorkOrderInventoryItem_workOrderId_idx`(`workOrderId`),
    INDEX `WorkOrderInventoryItem_inventoryItemId_idx`(`inventoryItemId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WorkOrderItemReturn` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `workOrderId` INTEGER NOT NULL,
    `photos` JSON NOT NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WorkOrderInventoryItemHistory` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `workOrderId` INTEGER NOT NULL,
    `requestedItemId` INTEGER NOT NULL,
    `inventoryItemId` INTEGER NOT NULL,
    `itemNameSnapshot` VARCHAR(191) NOT NULL,
    `action` VARCHAR(191) NOT NULL,
    `quantity` INTEGER NULL,
    `previousQuantity` INTEGER NULL,
    `note` TEXT NULL,
    `actorId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `WorkOrderInventoryItemHistory_workOrderId_idx`(`workOrderId`),
    INDEX `WorkOrderInventoryItemHistory_requestedItemId_idx`(`requestedItemId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `WorkOrderInventoryItem` ADD CONSTRAINT `WorkOrderInventoryItem_workOrderId_fkey` FOREIGN KEY (`workOrderId`) REFERENCES `WorkOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WorkOrderInventoryItem` ADD CONSTRAINT `WorkOrderInventoryItem_inventoryItemId_fkey` FOREIGN KEY (`inventoryItemId`) REFERENCES `InventoryItem`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WorkOrderInventoryItem` ADD CONSTRAINT `WorkOrderInventoryItem_addedById_fkey` FOREIGN KEY (`addedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WorkOrderInventoryItem` ADD CONSTRAINT `WorkOrderInventoryItem_removedById_fkey` FOREIGN KEY (`removedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WorkOrderInventoryItem` ADD CONSTRAINT `WorkOrderInventoryItem_returnEventId_fkey` FOREIGN KEY (`returnEventId`) REFERENCES `WorkOrderItemReturn`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WorkOrderItemReturn` ADD CONSTRAINT `WorkOrderItemReturn_workOrderId_fkey` FOREIGN KEY (`workOrderId`) REFERENCES `WorkOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WorkOrderItemReturn` ADD CONSTRAINT `WorkOrderItemReturn_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WorkOrderInventoryItemHistory` ADD CONSTRAINT `WorkOrderInventoryItemHistory_workOrderId_fkey` FOREIGN KEY (`workOrderId`) REFERENCES `WorkOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WorkOrderInventoryItemHistory` ADD CONSTRAINT `WorkOrderInventoryItemHistory_requestedItemId_fkey` FOREIGN KEY (`requestedItemId`) REFERENCES `WorkOrderInventoryItem`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WorkOrderInventoryItemHistory` ADD CONSTRAINT `WorkOrderInventoryItemHistory_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
