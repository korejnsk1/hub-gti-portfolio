-- Módulos configuráveis (fase 2): identidade, telas e textos do módulo ficam em Sector.settings.
-- Só dados: a ASCOM mantém os nomes que já usava ("Materiais", "material") e ganha ícone e cor.
UPDATE `Sector`
SET `settings` = JSON_SET(COALESCE(`settings`, JSON_OBJECT()),
  '$.catalogLabel', 'Materiais',
  '$.itemLabel', 'material',
  '$.icon', 'Megaphone',
  '$.color', '#f97316')
WHERE `code` = 'ASCOM';
