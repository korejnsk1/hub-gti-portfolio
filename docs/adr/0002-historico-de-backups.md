# ADR 0002 — Histórico de backups no Monitoramento

Decisão aceita em 14/12/2026.

## Contexto

O calendário mostra 30 dias em Manaus. Um destino pode ter parado de enviar relatórios antes desse período ou acumular falhas desde o último sucesso.

## Decisão

A consulta traz os últimos 31 dias, a execução mais recente e o último sucesso por destino em uma única leitura. O horário de término define a ordem. Em caso de empate, prevalece o maior identificador. Ver `listBackupRuns` em `backend/src/utils/backupRuns.js:11` e `summarizeBackups` em `backend/src/utils/backups.js:24`.

A gravação e a limpeza de execuções com mais de 120 dias fazem parte da mesma transação. Ver `recordBackup` em `backend/src/utils/backupMonitor.js:8` e `saveBackupRun` em `backend/src/utils/backupRuns.js:3`.

## Alternativas descartadas e consequências

Consultar apenas o período visível confundiria um backup atrasado com um destino sem histórico. Buscar os dois últimos registros relevantes separadamente para cada destino multiplicaria as consultas. A solução usa funções de janela do MySQL 8 e ordena o histórico retido. Depois que a limpeza remove o último registro de um destino previsto, ele volta ao estado `never`.
