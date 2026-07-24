-- Snapshot do técnico no momento da avaliação (não usar mais Ticket.assignedTechId,
-- que muda se o chamado for reatribuído depois) + campo de resposta do admin.
ALTER TABLE `Feedback` ADD COLUMN `technicianId` INT NULL;
ALTER TABLE `Feedback` ADD COLUMN `adminResponse` TEXT NULL;
ALTER TABLE `Feedback` ADD COLUMN `adminResponseAt` DATETIME(3) NULL;
ALTER TABLE `Feedback` ADD COLUMN `adminResponseById` INT NULL;

CREATE INDEX `Feedback_technicianId_idx` ON `Feedback`(`technicianId`);

ALTER TABLE `Feedback` ADD CONSTRAINT `Feedback_technicianId_fkey`
  FOREIGN KEY (`technicianId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `Feedback` ADD CONSTRAINT `Feedback_adminResponseById_fkey`
  FOREIGN KEY (`adminResponseById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: para o histórico existente, o melhor dado disponível é o técnico
-- atualmente atribuído ao chamado (mesma inferência usada antes desta migration).
UPDATE `Feedback` f
JOIN `Ticket` t ON t.id = f.ticketId
SET f.technicianId = t.assignedTechId
WHERE f.technicianId IS NULL;
