-- Acompanhamento de SLA dos chamados: metas congeladas no chamado, prazos em tempo útil, linha do tempo,
-- justificativa e preferência de aviso. Nada é preenchido aqui: chamados antigos seguem sem SLA.

ALTER TABLE `Category`
  ADD COLUMN `slaResponseMinutes` INTEGER NULL,
  ADD COLUMN `slaExempt` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `Subcategory`
  ADD COLUMN `slaResponseMinutes` INTEGER NULL,
  ADD COLUMN `slaExempt` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `Ticket`
  ADD COLUMN `slaStartAt` DATETIME(3) NULL,
  ADD COLUMN `slaResponseMinutes` INTEGER NULL,
  ADD COLUMN `slaResolveMinutes` INTEGER NULL,
  ADD COLUMN `slaPausedSec` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `slaResponseDeadline` DATETIME(3) NULL,
  ADD COLUMN `slaRespondedAt` DATETIME(3) NULL,
  ADD COLUMN `slaWarnedAt` DATETIME(3) NULL,
  ADD COLUMN `slaBreachedAt` DATETIME(3) NULL,
  ADD COLUMN `slaResponseBreachedAt` DATETIME(3) NULL,
  ADD COLUMN `slaReason` VARCHAR(20) NULL,
  ADD COLUMN `slaReasonNote` TEXT NULL;

CREATE INDEX `Ticket_slaStartAt_status_idx` ON `Ticket`(`slaStartAt`, `status`);

ALTER TABLE `User` ADD COLUMN `notifySla` BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE `TicketSlaEvent` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `ticketId` INTEGER NOT NULL,
  `type` VARCHAR(20) NOT NULL,
  `note` TEXT NULL,
  `deadline` DATETIME(3) NULL,
  `actorId` INTEGER NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `TicketSlaEvent_ticketId_idx`(`ticketId`),
  INDEX `TicketSlaEvent_actorId_fkey`(`actorId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `TicketSlaEvent` ADD CONSTRAINT `TicketSlaEvent_ticketId_fkey` FOREIGN KEY (`ticketId`) REFERENCES `Ticket`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `TicketSlaEvent` ADD CONSTRAINT `TicketSlaEvent_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- A coluna nasceu VARCHAR(191) e o schema diz Text: a política de SLA (JSON) não cabia nela
ALTER TABLE `ConfigFlag` MODIFY `value` TEXT NOT NULL;
