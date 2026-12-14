CREATE TABLE `BackupRequest` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `target` VARCHAR(40) NULL,
  `status` ENUM('PENDING', 'RUNNING', 'DONE', 'FAILED', 'EXPIRED') NOT NULL DEFAULT 'PENDING',
  `requestedById` INTEGER NOT NULL,
  `requestedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `claimedAt` DATETIME(3) NULL,
  `finishedAt` DATETIME(3) NULL,

  INDEX `BackupRequest_status_requestedAt_idx`(`status`, `requestedAt`),
  PRIMARY KEY (`id`),
  CONSTRAINT `BackupRequest_requestedById_fkey` FOREIGN KEY (`requestedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Execuções informadas pelo servidor de backups.
CREATE TABLE `BackupRun` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `target` VARCHAR(40) NOT NULL,
  `label` VARCHAR(80) NOT NULL,
  `status` ENUM('SUCCESS', 'FAILED') NOT NULL,
  `startedAt` DATETIME(3) NOT NULL,
  `finishedAt` DATETIME(3) NOT NULL,
  `sizeBytes` BIGINT NULL,
  `durationSec` INTEGER NULL,
  `fileName` VARCHAR(160) NULL,
  `message` TEXT NULL,
  `host` VARCHAR(80) NULL,
  `forced` BOOLEAN NOT NULL DEFAULT false,
  `requestId` INTEGER NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `BackupRun_target_finishedAt_idx`(`target`, `finishedAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
