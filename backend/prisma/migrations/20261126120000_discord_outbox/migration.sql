-- Bot do Discord: fila de envio persistente (sobrevive a reinícios) e registro dos avisos publicados, para
-- editá-los quando o chamado anda. Conta do Discord vinculada ao usuário, para os botões dos avisos.

CREATE TABLE `DiscordMessage` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `channelId` VARCHAR(20) NOT NULL,
  `kind` VARCHAR(20) NOT NULL,
  `refType` VARCHAR(10) NULL,
  `refId` INTEGER NULL,
  `body` MEDIUMTEXT NOT NULL,
  `state` TEXT NULL,
  `version` INTEGER NOT NULL DEFAULT 0,
  `messageId` VARCHAR(20) NULL,
  `status` VARCHAR(10) NOT NULL DEFAULT 'PENDING',
  `attempts` INTEGER NOT NULL DEFAULT 0,
  `nextAttemptAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `lastError` VARCHAR(300) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  `sentAt` DATETIME(3) NULL,

  INDEX `DiscordMessage_status_nextAttemptAt_idx`(`status`, `nextAttemptAt`),
  INDEX `DiscordMessage_refType_refId_idx`(`refType`, `refId`),
  INDEX `DiscordMessage_createdAt_idx`(`createdAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `User`
  ADD COLUMN `discordUserId` VARCHAR(20) NULL,
  ADD COLUMN `discordName` VARCHAR(40) NULL;

CREATE UNIQUE INDEX `User_discordUserId_key` ON `User`(`discordUserId`);
