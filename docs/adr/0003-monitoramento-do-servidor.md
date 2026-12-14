# ADR 0003 — Consulta do servidor no Zabbix

Decisão aceita em 14/12/2026.

## Contexto

O servidor Ubuntu do HUB pertence a um grupo separado dos computadores do mapa. A aba precisa mostrar a coleta atual e sete dias de histórico sem cadastrar o equipamento duas vezes.

## Decisão

Buscar o host pelo nome técnico configurado e reutilizar o cliente de leitura do HUB. Ver `findServer` em `backend/src/utils/serverMonitor.js:168` e `zabbixCall` em `backend/src/utils/zabbix.js:84`.

Consultar amostras para 24 horas e médias horárias para sete dias. Guardar a resposta em memória por URL, host e período durante o intervalo configurado. Ver `historyOf` em `backend/src/utils/serverMonitor.js:136` e `getServerMonitor` em `backend/src/utils/serverMonitor.js:212`.

## Alternativas descartadas e consequências

Adicionar o grupo ao mapa incluiria o servidor na frota. Copiar as séries para o MySQL exigiria coleta periódica e política de retenção próprias. Com a consulta direta, a disponibilidade e a retenção dos dados dependem do Zabbix. O token precisa de acesso de leitura ao grupo e aos métodos de histórico e tendências. Após reiniciar o backend, a primeira consulta de cada período refaz a coleta.
