-- Módulos de setor (ASCOM e os próximos): usuário pertence a um módulo, agenda separada por módulo
-- e tabelas próprias para as solicitações, isoladas de Ticket/WorkOrder da GTI.

-- AlterTable
ALTER TABLE `User` ADD COLUMN `sector` VARCHAR(20) NOT NULL DEFAULT 'GTI';
CREATE INDEX `User_sector_role_active_idx` ON `User`(`sector`, `role`, `active`);

-- AlterTable
ALTER TABLE `CalendarReminder` ADD COLUMN `sectorCode` VARCHAR(20) NOT NULL DEFAULT 'GTI';
CREATE INDEX `CalendarReminder_sectorCode_date_idx` ON `CalendarReminder`(`sectorCode`, `date`);

-- CreateTable
CREATE TABLE `Sector` (
    `code` VARCHAR(20) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `prefix` VARCHAR(8) NOT NULL,
    `description` TEXT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `statuses` JSON NOT NULL,
    `formFields` JSON NOT NULL,
    `settings` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SectorRequestType` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `sectorCode` VARCHAR(20) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `specs` TEXT NULL,
    `photo` VARCHAR(255) NULL,
    `gallery` JSON NULL,
    `requiresQuantity` BOOLEAN NOT NULL DEFAULT false,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SectorRequestType_sectorCode_active_sortOrder_idx`(`sectorCode`, `active`, `sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SectorRequest` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `number` VARCHAR(191) NOT NULL,
    `sectorCode` VARCHAR(20) NOT NULL,
    `typeId` INTEGER NULL,
    `typeName` VARCHAR(191) NOT NULL,
    `status` VARCHAR(40) NOT NULL,
    `requesterId` INTEGER NULL,
    `requesterName` VARCHAR(191) NOT NULL,
    `assignedToId` INTEGER NULL,
    `formData` JSON NOT NULL,
    `quantity` INTEGER NULL,
    `deliveryDate` DATE NULL,
    `eventDate` DATE NULL,
    `cancelNote` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `startedAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,

    UNIQUE INDEX `SectorRequest_number_key`(`number`),
    INDEX `SectorRequest_sectorCode_status_idx`(`sectorCode`, `status`),
    INDEX `SectorRequest_sectorCode_deliveryDate_idx`(`sectorCode`, `deliveryDate`),
    INDEX `SectorRequest_sectorCode_eventDate_idx`(`sectorCode`, `eventDate`),
    INDEX `SectorRequest_sectorCode_createdAt_idx`(`sectorCode`, `createdAt`),
    INDEX `SectorRequest_requesterId_idx`(`requesterId`),
    INDEX `SectorRequest_assignedToId_idx`(`assignedToId`),
    INDEX `SectorRequest_typeId_idx`(`typeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SectorRequestHistory` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `requestId` INTEGER NOT NULL,
    `fromStatus` VARCHAR(40) NULL,
    `toStatus` VARCHAR(40) NOT NULL,
    `actorId` INTEGER NULL,
    `note` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SectorRequestHistory_requestId_idx`(`requestId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SectorRequestMessage` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `requestId` INTEGER NOT NULL,
    `authorId` INTEGER NULL,
    `fromRequester` BOOLEAN NOT NULL DEFAULT false,
    `content` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SectorRequestMessage_requestId_idx`(`requestId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SectorRequestFile` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `requestId` INTEGER NOT NULL,
    `kind` VARCHAR(40) NOT NULL,
    `filename` VARCHAR(191) NOT NULL,
    `originalName` VARCHAR(191) NOT NULL,
    `mime` VARCHAR(100) NOT NULL,
    `size` INTEGER NOT NULL,
    `uploadedById` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SectorRequestFile_requestId_idx`(`requestId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SectorCounter` (
    `sectorCode` VARCHAR(20) NOT NULL,
    `date` DATE NOT NULL,
    `count` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`sectorCode`, `date`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `SectorRequestType` ADD CONSTRAINT `SectorRequestType_sectorCode_fkey` FOREIGN KEY (`sectorCode`) REFERENCES `Sector`(`code`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `SectorRequest` ADD CONSTRAINT `SectorRequest_sectorCode_fkey` FOREIGN KEY (`sectorCode`) REFERENCES `Sector`(`code`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `SectorRequest` ADD CONSTRAINT `SectorRequest_typeId_fkey` FOREIGN KEY (`typeId`) REFERENCES `SectorRequestType`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `SectorRequest` ADD CONSTRAINT `SectorRequest_requesterId_fkey` FOREIGN KEY (`requesterId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `SectorRequest` ADD CONSTRAINT `SectorRequest_assignedToId_fkey` FOREIGN KEY (`assignedToId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `SectorRequestHistory` ADD CONSTRAINT `SectorRequestHistory_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `SectorRequest`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `SectorRequestHistory` ADD CONSTRAINT `SectorRequestHistory_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `SectorRequestMessage` ADD CONSTRAINT `SectorRequestMessage_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `SectorRequest`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `SectorRequestMessage` ADD CONSTRAINT `SectorRequestMessage_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `SectorRequestFile` ADD CONSTRAINT `SectorRequestFile_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `SectorRequest`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `SectorRequestFile` ADD CONSTRAINT `SectorRequestFile_uploadedById_fkey` FOREIGN KEY (`uploadedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
