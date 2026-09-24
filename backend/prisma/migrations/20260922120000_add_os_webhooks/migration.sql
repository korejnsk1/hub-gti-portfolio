-- Webhooks de OS: cada registro vira um botão na tela da Ordem de Serviço (Config → Webhooks)
CREATE TABLE `OsWebhook` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `label` VARCHAR(191) NOT NULL,
  `url` VARCHAR(2048) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
