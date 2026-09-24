-- Webhooks de OS: método HTTP (POST envia o JSON no corpo; GET envia os mesmos campos na query
-- string) e, só para GET, a opção de abrir a página no navegador de quem clicou em vez de o
-- servidor chamar a URL. Um único ALTER para não deixar a migration aplicada pela metade.
ALTER TABLE `OsWebhook`
  ADD COLUMN `method` ENUM('GET', 'POST') NOT NULL DEFAULT 'POST',
  ADD COLUMN `openInBrowser` BOOLEAN NOT NULL DEFAULT false;
