-- Comentários internos da equipe nas solicitações dos módulos, com anexos
CREATE TABLE `SectorRequestComment` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `requestId` INTEGER NOT NULL,
    `authorId` INTEGER NULL,
    `content` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SectorRequestComment_requestId_idx`(`requestId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `SectorRequestComment` ADD CONSTRAINT `SectorRequestComment_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `SectorRequest`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `SectorRequestComment` ADD CONSTRAINT `SectorRequestComment_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `SectorRequestFile` ADD COLUMN `commentId` INTEGER NULL;
CREATE INDEX `SectorRequestFile_commentId_idx` ON `SectorRequestFile`(`commentId`);
ALTER TABLE `SectorRequestFile` ADD CONSTRAINT `SectorRequestFile_commentId_fkey` FOREIGN KEY (`commentId`) REFERENCES `SectorRequestComment`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
