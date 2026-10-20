-- Módulos configuráveis (fase 3): catálogo em Categoria > Subcategoria e campos próprios por
-- subcategoria. A conversão dos dados (categoria padrão, formulário v1 → v2) roda no boot, em
-- sectors/index.js, porque depende das regras do formulário.

-- CreateTable
CREATE TABLE `SectorCategory` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `sectorCode` VARCHAR(20) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SectorCategory_sectorCode_active_sortOrder_idx`(`sectorCode`, `active`, `sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `SectorCategory` ADD CONSTRAINT `SectorCategory_sectorCode_fkey` FOREIGN KEY (`sectorCode`) REFERENCES `Sector`(`code`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE `SectorRequestType` ADD COLUMN `categoryId` INTEGER NULL,
    ADD COLUMN `instructions` TEXT NULL,
    ADD COLUMN `fields` JSON NULL;
CREATE INDEX `SectorRequestType_categoryId_idx` ON `SectorRequestType`(`categoryId`);
ALTER TABLE `SectorRequestType` ADD CONSTRAINT `SectorRequestType_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `SectorCategory`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE `SectorRequest` ADD COLUMN `categoryId` INTEGER NULL,
    ADD COLUMN `categoryName` VARCHAR(191) NULL;
CREATE INDEX `SectorRequest_categoryId_idx` ON `SectorRequest`(`categoryId`);
ALTER TABLE `SectorRequest` ADD CONSTRAINT `SectorRequest_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `SectorCategory`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
