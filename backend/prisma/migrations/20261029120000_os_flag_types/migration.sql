-- Catálogo de flags das OS (antes eram só texto livre com três sugestões fixas)
CREATE TABLE `WorkOrderFlagType` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `label` VARCHAR(40) NOT NULL,
    `color` VARCHAR(7) NOT NULL,
    `description` VARCHAR(200) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `WorkOrderFlagType_label_key`(`label`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `WorkOrderFlag` ADD COLUMN `typeId` INTEGER NULL;
CREATE INDEX `WorkOrderFlag_typeId_idx` ON `WorkOrderFlag`(`typeId`);
ALTER TABLE `WorkOrderFlag` ADD CONSTRAINT `WorkOrderFlag_typeId_fkey` FOREIGN KEY (`typeId`) REFERENCES `WorkOrderFlagType`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- As três sugestões que a tela oferecia viram flags do catálogo
INSERT INTO `WorkOrderFlagType` (`label`, `color`, `sortOrder`) VALUES
  ('Aguardando Fonte', '#f59e0b', 0),
  ('Aguardando Rota', '#0ea5e9', 1),
  ('Aguardando Peça', '#f97316', 2);

-- Flags já lançadas com esses nomes passam a apontar para elas (comparação sem diferença de maiúsculas)
-- (COLLATE: a coluna antiga e a tabela nova podem ter collations diferentes no MySQL 8)
UPDATE `WorkOrderFlag` f JOIN `WorkOrderFlagType` t ON LOWER(TRIM(f.`label`)) COLLATE utf8mb4_unicode_ci = LOWER(t.`label`) COLLATE utf8mb4_unicode_ci SET f.`typeId` = t.`id`;
