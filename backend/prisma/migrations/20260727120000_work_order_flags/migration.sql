-- Flags livres numa OS (ex: "Aguardando Fonte", "Aguardando Rota"), refletidas no item
-- do Parqueamento vinculado enquanto a OS estiver ativa e a flag não resolvida.
CREATE TABLE `WorkOrderFlag` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `workOrderId` INT NOT NULL,
  `label` VARCHAR(191) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `createdById` INT NULL,
  `resolvedAt` DATETIME(3) NULL,
  `resolvedById` INT NULL,
  PRIMARY KEY (`id`),
  INDEX `WorkOrderFlag_workOrderId_idx` (`workOrderId`)
) DEFAULT CHARACTER SET utf8mb4;

ALTER TABLE `WorkOrderFlag` ADD CONSTRAINT `WorkOrderFlag_workOrderId_fkey`
  FOREIGN KEY (`workOrderId`) REFERENCES `WorkOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `WorkOrderFlag` ADD CONSTRAINT `WorkOrderFlag_createdById_fkey`
  FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `WorkOrderFlag` ADD CONSTRAINT `WorkOrderFlag_resolvedById_fkey`
  FOREIGN KEY (`resolvedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
