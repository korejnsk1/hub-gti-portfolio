# ADR 0001 — Atualização dos quadros de chamados e OS

Decisão aceita em 14/12/2026.

## Contexto

Uma única página de 500 registros pode excluir itens ainda em atendimento. Consultas simultâneas de filtros e eventos de OS também podem publicar dados fora de ordem.

## Decisão

- Paginar os ativos até o fim, mantendo o teto de cada resposta. Chamados usam cursor e OS usam deslocamento. As consultas de fechados continuam limitadas. Ver `activeTickets` em `frontend/src/features/tickets/useTicketsData.js:20`, `openOrders` em `frontend/src/features/workorders/useWorkOrdersData.js:34` e `listTickets` em `backend/src/controllers/ticketController.js:543`.
- Manter cargas independentes para quadro, histórico e filtros. Só a carga vigente pode substituir os dados ou registrar falha. Ver `useBoardRequest` em `frontend/src/features/boards/useBoardRequest.js:8`.
- Agrupar eventos por 1,5 segundo e adiar a atualização de abas ocultas. Para uma OS isolada, consultar a listagem por ID. Vínculos podem afetar vários cartões, por isso o quadro de chamados e as cadeias de OS precisam de atualização conjunta. Ver `useBoardRefresh` em `frontend/src/features/boards/useBoardRefresh.js:6`, `fetchBoard` em `frontend/src/features/workorders/useWorkOrdersData.js:45` e `listWorkOrders` em `backend/src/controllers/workOrderController.js:592`.

## Alternativas descartadas e consequências

Aumentar um limite fixo apenas deslocaria o corte. Usar o detalhe de OS para substituir o cartão perderia a cadeia e a contagem de devoluções pendentes da listagem. A paginação exige mais consultas para filas grandes. Se alguma página falhar, o quadro mantém a última carga completa e oferece nova tentativa.
