CREATE TABLE `CalendarReminder` (
  `id`          INT           NOT NULL AUTO_INCREMENT,
  `title`       VARCHAR(191)  NOT NULL,
  `note`        TEXT          NULL,
  `date`        DATE          NOT NULL,
  `color`       VARCHAR(191)  NOT NULL DEFAULT '#f59e0b',
  `createdById` INT           NULL,
  `createdAt`   DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `CalendarReminder_date_idx` (`date`),
  CONSTRAINT `CalendarReminder_createdById_fkey`
    FOREIGN KEY (`createdById`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
