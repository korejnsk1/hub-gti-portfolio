-- Formaliza o modo de controle do item de estoque (contador simples x unidades com
-- tombo/SN), antes inferido silenciosamente pela presença de InventoryUnit. Também
-- adiciona campos estruturados opcionais (fields no item, attributes na unidade) para
-- diferenciar unidades dentro de um mesmo item (ex: modelo/cor de notebooks).

ALTER TABLE `InventoryItem` ADD COLUMN `trackingMode` ENUM('QUANTITY', 'UNITS') NOT NULL DEFAULT 'QUANTITY';
ALTER TABLE `InventoryItem` ADD COLUMN `fields` JSON NULL;
ALTER TABLE `InventoryUnit` ADD COLUMN `attributes` JSON NULL;

-- Backfill: itens que já têm unidades cadastradas passam a ser tratados como UNITS.
UPDATE `InventoryItem` SET `trackingMode` = 'UNITS'
WHERE `id` IN (SELECT DISTINCT `itemId` FROM `InventoryUnit`);

UPDATE `InventoryItem` SET `fields` = JSON_ARRAY() WHERE `fields` IS NULL;
UPDATE `InventoryUnit` SET `attributes` = JSON_OBJECT() WHERE `attributes` IS NULL;

ALTER TABLE `InventoryItem` MODIFY `fields` JSON NOT NULL;
ALTER TABLE `InventoryUnit` MODIFY `attributes` JSON NOT NULL;
