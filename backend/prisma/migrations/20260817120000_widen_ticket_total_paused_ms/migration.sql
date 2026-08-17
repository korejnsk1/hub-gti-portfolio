-- totalPausedMs em INT estoura com ~24,8 dias de pausa acumulada (max INT = 2.147.483.647 ms).
-- Um chamado pausado por mais tempo que isso já falha com P2020 ("Value out of range")
-- ao tentar retomar. BIGINT resolve pra qualquer duração realista.
ALTER TABLE `Ticket` MODIFY COLUMN `totalPausedMs` BIGINT NOT NULL DEFAULT 0;
