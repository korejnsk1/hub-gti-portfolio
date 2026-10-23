-- Flags de pausa personalizadas dos chamados da GTI
CREATE TABLE `TicketFlag` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `label` VARCHAR(40) NOT NULL,
    `color` VARCHAR(7) NOT NULL,
    `description` VARCHAR(200) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `TicketFlag_label_key`(`label`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Ticket` ADD COLUMN `pauseFlagId` INTEGER NULL;
ALTER TABLE `Ticket` ADD CONSTRAINT `Ticket_pauseFlagId_fkey` FOREIGN KEY (`pauseFlagId`) REFERENCES `TicketFlag`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
