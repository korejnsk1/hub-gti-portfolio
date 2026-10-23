-- Anexos na conversa da solicitação: o arquivo aponta para a mensagem em que foi enviado
ALTER TABLE `SectorRequestFile` ADD COLUMN `messageId` INTEGER NULL;
CREATE INDEX `SectorRequestFile_messageId_idx` ON `SectorRequestFile`(`messageId`);
ALTER TABLE `SectorRequestFile` ADD CONSTRAINT `SectorRequestFile_messageId_fkey` FOREIGN KEY (`messageId`) REFERENCES `SectorRequestMessage`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
