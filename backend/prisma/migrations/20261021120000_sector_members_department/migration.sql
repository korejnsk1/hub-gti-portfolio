-- Módulos configuráveis (fase 1): o módulo pertence a um departamento (o chefe dele é o gestor) e a
-- equipe vira uma tabela de vínculo — um usuário pode atender vários módulos. `User.sector` segue
-- como lotação (quem é lotado num módulo continua fora da GTI).

-- AlterTable
ALTER TABLE `Sector` ADD COLUMN `departmentId` INTEGER NULL;
CREATE INDEX `Sector_departmentId_idx` ON `Sector`(`departmentId`);
ALTER TABLE `Sector` ADD CONSTRAINT `Sector_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE `SectorMember` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `sectorCode` VARCHAR(20) NOT NULL,
    `userId` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `SectorMember_sectorCode_userId_key`(`sectorCode`, `userId`),
    INDEX `SectorMember_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `SectorMember` ADD CONSTRAINT `SectorMember_sectorCode_fkey` FOREIGN KEY (`sectorCode`) REFERENCES `Sector`(`code`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `SectorMember` ADD CONSTRAINT `SectorMember_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Equipe atual: técnicos lotados num módulo passam a ser membros dele
INSERT INTO `SectorMember` (`sectorCode`, `userId`)
SELECT u.`sector`, u.`id` FROM `User` u
JOIN `Sector` s ON s.`code` = u.`sector`
WHERE u.`role` = 'TECHNICIAN' AND u.`sector` <> 'GTI';
