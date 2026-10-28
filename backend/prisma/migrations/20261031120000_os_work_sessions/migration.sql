-- CreateTable
CREATE TABLE `OsWorkSession` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `osId` INTEGER NOT NULL,
    `userId` INTEGER NOT NULL,
    `startedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `endedAt` DATETIME(3) NULL,
    `endReason` VARCHAR(191) NULL,
    `endNote` TEXT NULL,
    `endedById` INTEGER NULL,
    `activeOsId` INTEGER NULL,
    `activeUserId` INTEGER NULL,

    UNIQUE INDEX `OsWorkSession_activeOsId_key`(`activeOsId`),
    UNIQUE INDEX `OsWorkSession_activeUserId_key`(`activeUserId`),
    INDEX `OsWorkSession_osId_idx`(`osId`),
    INDEX `OsWorkSession_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `OsWorkSession` ADD CONSTRAINT `OsWorkSession_osId_fkey` FOREIGN KEY (`osId`) REFERENCES `WorkOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OsWorkSession` ADD CONSTRAINT `OsWorkSession_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OsWorkSession` ADD CONSTRAINT `OsWorkSession_endedById_fkey` FOREIGN KEY (`endedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

