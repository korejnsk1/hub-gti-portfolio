-- Regras de bloqueio "universais" da categoria (botão "Bloqueios" no painel de Categorias).
-- Valem para todas as subcategorias e são lidas depois das regras de cada subcategoria.
-- Só cria a coluna se ela ainda não existir: um banco de teste pode já ter recebido esta mudança
-- com o nome antigo da migration (20261215120000_category_block_rules).
SET @has_col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Category' AND COLUMN_NAME = 'blockRules'
);
SET @ddl := IF(@has_col = 0, 'ALTER TABLE `Category` ADD COLUMN `blockRules` TEXT NULL', 'SELECT 1');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
