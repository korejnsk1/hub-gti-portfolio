-- Redes (faixas de IP / switch) do mapa de Hosts: cada uma vira uma bolha própria ligada à ORGAO.

CREATE TABLE `HostNetwork` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(60) NOT NULL,
  `color` VARCHAR(20) NOT NULL DEFAULT '#0ea5e9',
  `cidrs` VARCHAR(500) NOT NULL,
  `switchHost` VARCHAR(100) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,

  UNIQUE INDEX `HostNetwork_name_key`(`name`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
