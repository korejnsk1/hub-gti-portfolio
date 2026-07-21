ALTER TABLE `Ticket` ADD COLUMN `reopenedAt` DATETIME(3) NULL;

CREATE INDEX `Ticket_reopenedAt_idx` ON `Ticket` (`reopenedAt`);
