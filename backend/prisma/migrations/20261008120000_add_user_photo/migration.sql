-- Foto de perfil do técnico/admin (nome do arquivo em uploads/avatars/<userId>/)
ALTER TABLE `User` ADD COLUMN `photo` VARCHAR(255) NULL;
