ALTER TABLE `Ticket` ADD COLUMN `trackToken` VARCHAR(64) NULL;

UPDATE `Ticket` SET `trackToken` = REPLACE(UUID(), '-', '') WHERE `trackToken` IS NULL;

ALTER TABLE `Ticket` MODIFY `trackToken` VARCHAR(64) NOT NULL;

CREATE UNIQUE INDEX `Ticket_trackToken_key` ON `Ticket` (`trackToken`);
