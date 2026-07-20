ALTER TABLE `InventoryItem` ADD COLUMN `defaultAssetSubcategoryId` INT NULL;

ALTER TABLE `InventoryItem` ADD CONSTRAINT `InventoryItem_defaultAssetSubcategoryId_fkey` FOREIGN KEY (`defaultAssetSubcategoryId`) REFERENCES `AssetSubcategory` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX `InventoryItem_defaultAssetSubcategoryId_idx` ON `InventoryItem` (`defaultAssetSubcategoryId`);
