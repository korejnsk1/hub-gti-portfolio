-- Módulos configuráveis (fase 4): SLA, prioridade e responsável padrão por subcategoria; tags e
-- pendências (flags) nas solicitações.

-- AlterTable
ALTER TABLE `SectorRequestType` ADD COLUMN `slaHours` INTEGER NULL,
    ADD COLUMN `priority` VARCHAR(10) NOT NULL DEFAULT 'MEDIUM',
    ADD COLUMN `defaultAssigneeId` INTEGER NULL;
CREATE INDEX `SectorRequestType_defaultAssigneeId_fkey` ON `SectorRequestType`(`defaultAssigneeId`);
ALTER TABLE `SectorRequestType` ADD CONSTRAINT `SectorRequestType_defaultAssigneeId_fkey` FOREIGN KEY (`defaultAssigneeId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE `SectorRequest` ADD COLUMN `priority` VARCHAR(10) NOT NULL DEFAULT 'MEDIUM',
    ADD COLUMN `dueAt` DATETIME(3) NULL;
CREATE INDEX `SectorRequest_sectorCode_dueAt_idx` ON `SectorRequest`(`sectorCode`, `dueAt`);

-- CreateTable
CREATE TABLE `SectorTag` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `sectorCode` VARCHAR(20) NOT NULL,
    `label` VARCHAR(40) NOT NULL,
    `color` VARCHAR(20) NOT NULL DEFAULT '#3b82f6',
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SectorTag_sectorCode_active_sortOrder_idx`(`sectorCode`, `active`, `sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `SectorTag` ADD CONSTRAINT `SectorTag_sectorCode_fkey` FOREIGN KEY (`sectorCode`) REFERENCES `Sector`(`code`) ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE `SectorRequestTag` (
    `requestId` INTEGER NOT NULL,
    `tagId` INTEGER NOT NULL,

    INDEX `SectorRequestTag_tagId_idx`(`tagId`),
    PRIMARY KEY (`requestId`, `tagId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `SectorRequestTag` ADD CONSTRAINT `SectorRequestTag_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `SectorRequest`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `SectorRequestTag` ADD CONSTRAINT `SectorRequestTag_tagId_fkey` FOREIGN KEY (`tagId`) REFERENCES `SectorTag`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE `SectorRequestFlag` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `requestId` INTEGER NOT NULL,
    `label` VARCHAR(120) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdById` INTEGER NULL,
    `resolvedAt` DATETIME(3) NULL,
    `resolvedById` INTEGER NULL,

    INDEX `SectorRequestFlag_requestId_idx`(`requestId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `SectorRequestFlag` ADD CONSTRAINT `SectorRequestFlag_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `SectorRequest`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `SectorRequestFlag` ADD CONSTRAINT `SectorRequestFlag_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `SectorRequestFlag` ADD CONSTRAINT `SectorRequestFlag_resolvedById_fkey` FOREIGN KEY (`resolvedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
