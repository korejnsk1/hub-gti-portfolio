// Arrastar solicitações entre as colunas do quadro do módulo: cada coluna é um status do fluxo, e o
// movimento só vale se o fluxo tiver a transição para quem arrasta (as mesmas regras de allowedEdges no
// servidor, via flowRules.availableEdges). Usado pelo painel (equipe) e pela prévia do fluxo.

import { availableEdges, statusByKey } from "./flow/flowRules";

// → { edge } (a transição, com label/requiresNote/danger/final/done) ou { reason }
export function sectorMove(statuses, request, fromKey, toKey, viewer = "staff") {
  if (fromKey === toKey) return { reason: null };
  if (request.approvalStatus === "PENDING" && viewer === "staff") return { reason: "Aguardando aprovação" };
  if (request.approvalStatus === "REJECTED") return { reason: "Reprovada na aprovação" };
  const edge = availableEdges(statuses, request, viewer).find((e) => e.to === toKey);
  if (edge) return { edge };
  const from = statusByKey(statuses, request.status)?.label ?? request.status;
  const to = statusByKey(statuses, toKey)?.label ?? toKey;
  return { reason: `O fluxo não leva de "${from}" para "${to}"` };
}

export const sectorCanMove = (statuses, request, fromKey, toKey, viewer) => {
  const r = sectorMove(statuses, request, fromKey, toKey, viewer);
  return r.edge ? true : (r.reason ?? false);
};

// Pede confirmação (e motivo, se exigido) antes: transições com motivo, destrutivas ou que encerram sem entrega
export const needsConfirm = (edge) => !!(edge.requiresNote || edge.danger || (edge.final && !edge.done));
