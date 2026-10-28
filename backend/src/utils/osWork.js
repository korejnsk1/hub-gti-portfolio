// Tempo de trabalho em OS de manutenção (tabela OsWorkSession). Uma sessão aberta = alguém trabalhando
// agora; os índices únicos activeOsId/activeUserId garantem uma pessoa por OS e uma OS por pessoa.

const plain = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

// "Manutenção", "Manutenção de Rede", "Manutenção de Câmera"… — mesmo critério da barra de etapas do chamado
export const isMaintenanceType = (tipo) => plain(tipo?.name).startsWith("manutencao");

// RECURSO = o ADMIN desligou o controle de tempo em Configurações › Sistema
export const WORK_END_REASONS = ["PAUSA", "ADMIN", "CONCLUIDA", "CANCELADA", "REMOVIDO", "TIPO", "DESATIVADO", "RECURSO"];

// Por que o trabalho parou (obrigatório ao pausar e ao parar alguém). Espelhado em osDetail/workTime.js.
export const WORK_PAUSE_REASONS = {
  AGUARDANDO_PECA:     "Aguardando peça",
  AGUARDANDO_USUARIO:  "Aguardando o usuário",
  AGUARDANDO_TERCEIRO: "Aguardando fornecedor ou garantia",
  OUTRA_DEMANDA:       "Atender outra demanda",
  INTERVALO:           "Intervalo",
  FIM_EXPEDIENTE:      "Fim do expediente",
  ESQUECIDO:           "Esqueceu o trabalho aberto",
  OUTRO:               "Outro",
};

// "Outro" não diz nada sozinho: exige a descrição
export function pauseReasonError(reason, note) {
  if (!Object.hasOwn(WORK_PAUSE_REASONS, reason ?? "")) return "Escolha o motivo da pausa.";
  if (reason === "OUTRO" && !note) return "Descreva o motivo da pausa.";
  return null;
}

const workUser = { select: { id: true, name: true } };

export const workSessionsInclude = {
  orderBy: { startedAt: "asc" },
  include: { user: workUser, endedBy: workUser },
};

export function formatWorkSession(s) {
  return {
    id:        s.id,
    user:      s.user ? { id: s.user.id, name: s.user.name } : { id: s.userId, name: "—" },
    startedAt: s.startedAt,
    endedAt:   s.endedAt,
    endReason:   s.endReason,
    pauseReason: s.pauseReason ?? null,
    endNote:     s.endNote ?? null,
    endedBy:   s.endedBy ? { id: s.endedBy.id, name: s.endedBy.name } : null,
  };
}

// Por que não dá para assumir esta OS agora (null = pode). Lido de novo depois de um conflito no banco,
// para a mensagem sair certa mesmo quando dois cliques chegam juntos.
export async function workConflict(db, osId, userId) {
  const [onOs, mine] = await Promise.all([
    db.osWorkSession.findUnique({ where: { activeOsId: osId }, include: { user: workUser } }),
    db.osWorkSession.findUnique({ where: { activeUserId: userId }, include: { os: { select: { id: true, osNumber: true } } } }),
  ]);
  if (onOs && onOs.userId === userId) {
    return { code: "ALREADY_WORKING", error: "Você já está trabalhando nesta OS." };
  }
  if (onOs) {
    return {
      code: "OS_BUSY",
      error: `${onOs.user.name} já está trabalhando nesta OS. Aguarde o trabalho ser parado ou peça a um administrador.`,
      worker: { id: onOs.user.id, name: onOs.user.name },
    };
  }
  if (mine) {
    return {
      code: "USER_BUSY",
      error: `Você já está trabalhando na ${mine.os.osNumber}. Pare o trabalho nela antes de assumir outra.`,
      activeOs: { id: mine.os.id, osNumber: mine.os.osNumber },
    };
  }
  return null;
}

// Encerra as sessões abertas que batem com `where` (ex.: { activeOsId } ou { activeUserId }) e devolve as OS
// afetadas, para avisar as telas. Seguro com chamadas simultâneas: só fecha o que ainda está aberto.
export async function closeWork(db, where, { reason, endedById = null, note = null, now = new Date() }) {
  const open = await db.osWorkSession.findMany({ where: { ...where, endedAt: null }, select: { id: true, osId: true } });
  if (!open.length) return [];
  await db.osWorkSession.updateMany({
    where: { id: { in: open.map((s) => s.id) }, endedAt: null },
    data: { endedAt: now, activeOsId: null, activeUserId: null, endReason: reason, endedById, endNote: note },
  });
  return [...new Set(open.map((s) => s.osId))];
}
