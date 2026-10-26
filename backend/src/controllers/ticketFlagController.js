import { prisma } from "../config/prisma.js";
import { flagCatalog } from "./flagCatalog.js";

// Flags de pausa personalizadas dos chamados da GTI (ex.: "Aguardando peça", "Aguardando usuário").
// "Pausado" e "Em manutenção" continuam como status próprios; estas flags pausam o chamado em PAUSADO
// e só mudam o nome e a cor que aparecem nele. Quem atende escolhe; só o ADMIN cria e edita.

const countBy = (rows, key) => Object.fromEntries(rows.map((g) => [g[key], g._count._all]));

const catalog = flagCatalog({
  model: () => prisma.ticketFlag,
  // Nomes das pausas que já existem: uma flag com o mesmo nome confundiria quem lê o quadro
  reserved: ["pausado", "em manutenção", "em manutencao", "manutenção", "manutencao"],
  usage: async () => {
    const [total, now] = await Promise.all([
      prisma.ticket.groupBy({ by: ["pauseFlagId"], where: { pauseFlagId: { not: null } }, _count: { _all: true } }),
      prisma.ticket.groupBy({ by: ["pauseFlagId"], where: { pauseFlagId: { not: null }, status: "PAUSADO" }, _count: { _all: true } }),
    ]);
    return { total: countBy(total, "pauseFlagId"), now: countBy(now, "pauseFlagId") };
  },
  used: (id) => prisma.ticket.count({ where: { pauseFlagId: id } }),
  audit: { action: "TICKET_FLAG", target: "TicketFlag", noun: "Flag de pausa" },
});

export const listTicketFlags = catalog.list;
export const createTicketFlag = catalog.create;
export const updateTicketFlag = catalog.update;
export const deleteTicketFlag = catalog.remove;
export const reorderTicketFlags = catalog.reorder;

// Flags das OS: etiquetas coloridas que separam as OS no painel (ex.: "Aguardando peça", "Urgente").
// Uma OS pode ter várias; quem atende aplica e remove, só o ADMIN cria e edita o catálogo.
const os = flagCatalog({
  model: () => prisma.workOrderFlagType,
  usage: async () => {
    const [total, now] = await Promise.all([
      prisma.workOrderFlag.groupBy({ by: ["typeId"], where: { typeId: { not: null } }, _count: { _all: true } }),
      prisma.workOrderFlag.groupBy({ by: ["typeId"], where: { typeId: { not: null }, resolvedAt: null, workOrder: { status: { in: ["ABERTA", "EM_ANDAMENTO"] } } }, _count: { _all: true } }),
    ]);
    return { total: countBy(total, "typeId"), now: countBy(now, "typeId") };
  },
  used: (id) => prisma.workOrderFlag.count({ where: { typeId: id } }),
  audit: { action: "OS_FLAG", target: "WorkOrderFlagType", noun: "Flag de OS" },
});

export const listOsFlagTypes = os.list;
export const createOsFlagType = os.create;
export const updateOsFlagType = os.update;
export const deleteOsFlagType = os.remove;
export const reorderOsFlagTypes = os.reorder;
