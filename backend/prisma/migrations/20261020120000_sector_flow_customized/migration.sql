-- Fluxo de status editável pela equipe do setor: depois de editado, o deploy não sobrescreve mais
-- os status do módulo com a definição padrão do código.
ALTER TABLE `Sector` ADD COLUMN `flowCustomized` BOOLEAN NOT NULL DEFAULT false;
