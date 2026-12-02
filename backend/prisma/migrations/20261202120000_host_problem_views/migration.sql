-- Problemas do Zabbix já vistos por cada pessoa na tela Hosts (o computador para de piscar para ela).

CREATE TABLE `HostProblemView` (
  `userId` INTEGER NOT NULL,
  `eventId` VARCHAR(24) NOT NULL,
  `viewedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `HostProblemView_viewedAt_idx`(`viewedAt`),
  PRIMARY KEY (`userId`, `eventId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
