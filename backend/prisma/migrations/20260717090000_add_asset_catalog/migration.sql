CREATE TABLE `AssetDepartment` (
  `id`        INT          NOT NULL AUTO_INCREMENT,
  `name`      VARCHAR(191) NOT NULL,
  `photo`     VARCHAR(191) NULL,
  `sortOrder` INT          NOT NULL DEFAULT 0,
  `active`    BOOLEAN      NOT NULL DEFAULT true,
  `createdAt` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `AssetDepartment_active_sortOrder_idx` (`active`, `sortOrder`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `AssetCategory` (
  `id`           INT          NOT NULL AUTO_INCREMENT,
  `departmentId` INT          NOT NULL,
  `name`         VARCHAR(191) NOT NULL,
  `photo`        VARCHAR(191) NULL,
  `sortOrder`    INT          NOT NULL DEFAULT 0,
  `active`       BOOLEAN      NOT NULL DEFAULT true,
  `createdAt`    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `AssetCategory_departmentId_active_sortOrder_idx` (`departmentId`, `active`, `sortOrder`),
  CONSTRAINT `AssetCategory_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `AssetDepartment` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `AssetSubcategory` (
  `id`         INT          NOT NULL AUTO_INCREMENT,
  `categoryId` INT          NOT NULL,
  `name`       VARCHAR(191) NOT NULL,
  `photo`      VARCHAR(191) NULL,
  `fields`     JSON         NOT NULL,
  `sortOrder`  INT          NOT NULL DEFAULT 0,
  `active`     BOOLEAN      NOT NULL DEFAULT true,
  `createdAt`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `AssetSubcategory_categoryId_active_sortOrder_idx` (`categoryId`, `active`, `sortOrder`),
  CONSTRAINT `AssetSubcategory_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `AssetCategory` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Asset` ADD COLUMN `subcategoryId` INT NULL;
ALTER TABLE `Asset` ADD COLUMN `photo` VARCHAR(191) NULL;
ALTER TABLE `Asset` ADD COLUMN `attributes` JSON NULL;

ALTER TABLE `Asset` ADD CONSTRAINT `Asset_subcategoryId_fkey` FOREIGN KEY (`subcategoryId`) REFERENCES `AssetSubcategory` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX `Asset_subcategoryId_idx` ON `Asset` (`subcategoryId`);

-- Bucket "Legado" para os ativos já existentes (sem categoria até então), preservando
-- os mesmos 4 campos que já existiam como colunas fixas (cpu/ram/storage/operatingSystem)
-- agora como campos dinâmicos da subcategoria. Não são obrigatórios porque parte dos
-- ativos hoje (ex: periféricos entregues via chamado) não preenche essas specs.
INSERT INTO `AssetDepartment` (`name`, `sortOrder`) VALUES ('Informática', 0);
SET @deptId = LAST_INSERT_ID();

INSERT INTO `AssetCategory` (`departmentId`, `name`, `sortOrder`) VALUES (@deptId, 'Computadores', 0);
SET @catId = LAST_INSERT_ID();

INSERT INTO `AssetSubcategory` (`categoryId`, `name`, `fields`, `sortOrder`) VALUES (
  @catId,
  'Legado',
  '[{"key":"cpu","label":"CPU","type":"text","required":false},{"key":"ram","label":"RAM","type":"text","required":false},{"key":"storage","label":"Armazenamento","type":"text","required":false},{"key":"operatingSystem","label":"Sistema Operacional","type":"text","required":false}]',
  0
);
SET @subId = LAST_INSERT_ID();

UPDATE `Asset` SET
  `subcategoryId` = @subId,
  `attributes` = JSON_OBJECT(
    'cpu', COALESCE(`cpu`, ''),
    'ram', COALESCE(`ram`, ''),
    'storage', COALESCE(`storage`, ''),
    'operatingSystem', COALESCE(`operatingSystem`, '')
  )
WHERE `subcategoryId` IS NULL;
