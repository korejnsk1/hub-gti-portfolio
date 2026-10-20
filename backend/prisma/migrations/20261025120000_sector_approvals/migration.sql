-- Módulos configuráveis (fase 5): aprovação do chefe de quem pede (simples) e também do gestor do
-- módulo (dupla), configurada por subcategoria.

-- AlterTable
ALTER TABLE `SectorRequestType` ADD COLUMN `requiresApproval` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `dualApproval` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `SectorRequest` ADD COLUMN `approvalStatus` VARCHAR(12) NOT NULL DEFAULT 'NOT_REQUIRED';

-- CreateTable
CREATE TABLE `SectorRequestApproval` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `requestId` INTEGER NOT NULL,
    `stage` INTEGER NOT NULL,
    `departmentId` INTEGER NULL,
    `status` VARCHAR(12) NOT NULL DEFAULT 'PENDING',
    `note` TEXT NULL,
    `decidedById` INTEGER NULL,
    `decidedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SectorRequestApproval_requestId_idx`(`requestId`),
    INDEX `SectorRequestApproval_departmentId_status_idx`(`departmentId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `SectorRequestApproval` ADD CONSTRAINT `SectorRequestApproval_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `SectorRequest`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `SectorRequestApproval` ADD CONSTRAINT `SectorRequestApproval_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `SectorRequestApproval` ADD CONSTRAINT `SectorRequestApproval_decidedById_fkey` FOREIGN KEY (`decidedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
