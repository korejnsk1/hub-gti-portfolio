-- Grupos do mapa de Hosts gravados no banco (antes ficavam só no navegador de cada ADMIN).

CREATE TABLE `HostGroup` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(60) NOT NULL,
  `color` VARCHAR(20) NOT NULL DEFAULT '#3b82f6',
  `prefix` VARCHAR(30) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,

  UNIQUE INDEX `HostGroup_name_key`(`name`),
  UNIQUE INDEX `HostGroup_prefix_key`(`prefix`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `HostGroupMember` (
  `hostname` VARCHAR(100) NOT NULL,
  `groupId` INTEGER NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `HostGroupMember_groupId_idx`(`groupId`),
  PRIMARY KEY (`hostname`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `HostGroupMember` ADD CONSTRAINT `HostGroupMember_groupId_fkey` FOREIGN KEY (`groupId`) REFERENCES `HostGroup`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
