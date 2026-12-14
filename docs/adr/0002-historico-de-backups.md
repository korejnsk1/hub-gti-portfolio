# ADR 0002 — Histórico de backups no Monitoramento

Decisão aceita em 14/12/2026.

## Contexto

O calendário mostra 30 dias em Manaus. Um destino pode ter parado de enviar relatórios antes desse período ou acumular falhas desde o último sucesso.

## Decisão

A consulta traz os últimos 31 dias, a execução mais recente e o último sucesso por destino em uma única leitura. O horário de término define a ordem. Em caso de empate, prevalece o maior identificador. Ver `listBackupRuns` em `backend/src/utils/backupRuns.js:11` e `summarizeBackups` em `backend/src/utils/backups.js:24`.

A gravação e a limpeza de execuções com mais de 120 dias fazem parte da mesma transação. Ver `recordBackup` em `backend/src/utils/backupMonitor.js:29` e `saveBackupRun` em `backend/src/utils/backupRuns.js:3`.

## Alternativas descartadas e consequências

Consultar apenas o período visível confundiria um backup atrasado com um destino sem histórico. Buscar os dois últimos registros relevantes separadamente para cada destino multiplicaria as consultas. A solução usa funções de janela do MySQL 8 e ordena o histórico retido. Depois que a limpeza remove o último registro de um destino previsto, ele volta ao estado `never`.

## Solicitações de execução imediata

O HUB não tem acesso para executar comandos no servidor. O script do servidor consulta uma fila persistente no MySQL. Um pedido geral pode gerar vários relatórios, por isso a conclusão do pedido é independente do envio de cada relatório.

Uma fila em memória perderia pedidos ao reiniciar o HUB. Consultar a fila e inserir sem bloqueio permitiria duplicatas em cliques simultâneos. A criação bloqueia a linha de configuração do módulo até concluir a transação com a auditoria. Um pedido ativo geral cobre qualquer destino. Um pedido específico cobre apenas o mesmo destino. Ver `enqueueRequest` em `backend/src/utils/backupRequests.js:25`.

O servidor assume o pedido pendente mais antigo por atualização condicional. Se outro servidor chegar primeiro, há uma segunda tentativa. Apenas quem consegue mudar o estado de pendente para em execução recebe o pedido. Ver `claimRequest` em `backend/src/utils/backupRequests.js:47`.

A expiração dispensa uma tarefa periódica. Ao solicitar, consultar a fila ou abrir o painel, o HUB expira pedidos com mais de 10 minutos de espera ou mais de 40 minutos em execução. O painel mostra a expiração mais recente durante 24 horas a partir do registro da expiração. Ver `expireRequests` e `listRequests` em `backend/src/utils/backupRequests.js:15` e `:71`, e `backupOverview` em `backend/src/utils/backupMonitor.js:33`.
