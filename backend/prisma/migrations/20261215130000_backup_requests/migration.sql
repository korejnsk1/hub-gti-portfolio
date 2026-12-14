-- Pedidos de backup feitos pelo botão da aba Backups (o servidor busca a fila) e marca de backup manual.
-- Separada da 20261215120000_backup_runs porque aquela já foi aplicada em produção.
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

ALTER TABLE `BackupRun` ADD COLUMN `forced` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `requestId` INTEGER NULL;
