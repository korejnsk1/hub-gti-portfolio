/**
 * demo.js: popula o banco com dados fictícios para conhecer o sistema.
 * Rode depois do seed (`npm run prisma:seed && npm run demo`). Pessoas, setores e chamados são inventados.
 * Todos os usuários da demonstração entram com a senha Demo@1234.
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";
import crypto from "crypto";

const prisma = new PrismaClient();

let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

function makeCpf() {
  const d = Array.from({ length: 9 }, () => Math.floor(rand() * 10));
  for (const n of [9, 10]) {
    const s = d.slice(0, n).reduce((acc, v, i) => acc + v * (n + 1 - i), 0);
    d.push(((s * 10) % 11) % 10);
  }
  return d.join("");
}

const DAY = 86_400_000;
const at = (daysAgo, hour = 9, min = 0) => {
  const d = new Date(Date.now() - daysAgo * DAY);
  d.setHours(hour, min, 0, 0);
  return d;
};
const plusMin = (date, m) => new Date(date.getTime() + m * 60_000);
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, "");

async function main() {
  if (await prisma.ticket.count()) {
    console.log("O banco já tem chamados: a demonstração não foi aplicada.");
    return;
  }
  const hash = await bcrypt.hash("Demo@1234", 10);
  const units = Object.fromEntries((await prisma.unit.findMany()).map((u) => [u.name, u]));

  const deptNames = ["Gabinete", "Protocolo", "Recursos Humanos", "Assessoria Jurídica", "Comunicação", "Financeiro", "Ouvidoria", "Logística"];
  const depts = {};
  for (const name of deptNames) {
    depts[name] = await prisma.department.upsert({ where: { name }, create: { name, active: true }, update: {} });
  }

  const staff = [
    ["Ana Ribeiro", "NSS"], ["Bruno Castro", "NSS"], ["Carla Menezes", "NIR"],
    ["Diego Farias", "NIR"], ["Eduarda Lins", "NMT"], ["Felipe Moraes", "NMT"],
  ];
  const techs = [];
  for (const [name, nucleo] of staff) {
    techs.push(await prisma.user.create({
      data: {
        cpf: makeCpf(), name, passwordHash: hash, role: "TECHNICIAN", nucleoResponsavel: nucleo,
        unitId: units[nucleo]?.id ?? null, email: `${name.split(" ")[0].toLowerCase()}@exemplo.org`,
      },
    }));
  }

  const people = [
    "Helena Duarte", "Igor Santana", "Juliana Prado", "Lucas Teixeira", "Marina Coelho", "Nicolas Barros",
    "Olívia Pacheco", "Paulo Vieira", "Rafaela Nunes", "Sérgio Aguiar", "Tatiana Rocha", "Vinícius Melo",
  ];
  const users = [];
  for (const [i, name] of people.entries()) {
    const dept = depts[deptNames[i % deptNames.length]];
    users.push(await prisma.user.create({
      data: {
        cpf: makeCpf(), name, passwordHash: hash, role: i < 3 ? "CHEFE_SETOR" : "USER", isChefe: i < 3,
        departmentId: dept.id, email: `${name.split(" ")[0].toLowerCase()}@exemplo.org`,
      },
    }));
  }

  const subs = await prisma.subcategory.findMany({ include: { category: true } });
  const nucleoOf = (sub) => {
    const c = sub.category.name;
    if (/Internet|Rede/.test(c)) return "NIR";
    if (/Computador|Impressora/.test(c)) return "NMT";
    return "NSS";
  };
  const descriptions = {
    Computador: ["O computador desliga sozinho depois de alguns minutos.", "Tela azul ao abrir o sistema de protocolo.", "Teclado com várias teclas sem responder."],
    Internet: ["A internet cai várias vezes ao dia na sala.", "Páginas demoram muito para carregar desde ontem."],
    "Rede/Servidor": ["Preciso de acesso à pasta compartilhada do setor.", "Servidor novo no setor precisa de usuário de rede."],
    Impressora: ["A impressora do corredor não aparece na lista.", "Papel enroscando em toda impressão frente e verso."],
  };

  const flow = ["OPEN", "VIEWED", "IN_SERVICE", "COMPLETED"];
  const plan = [
    ...Array(26).fill("COMPLETED"), ...Array(6).fill("IN_SERVICE"), ...Array(4).fill("VIEWED"),
    ...Array(7).fill("OPEN"), ...Array(2).fill("PAUSADO"), ...Array(2).fill("CANCELADO"),
  ];
  const counters = new Map();
  const created = [];

  for (const [i, final] of plan.entries()) {
    const daysAgo = final === "COMPLETED" || final === "CANCELADO" ? 2 + Math.floor(rand() * 27) : Math.floor(rand() * 3);
    const openedAt = at(daysAgo, 8 + Math.floor(rand() * 9), Math.floor(rand() * 60));
    const sub = pick(subs);
    const nucleo = nucleoOf(sub);
    const requester = pick(users);
    const tech = pick(techs.filter((t) => t.nucleoResponsavel === nucleo));
    const dept = await prisma.department.findUnique({ where: { id: requester.departmentId } });

    const key = ymd(openedAt);
    const n = (counters.get(key) ?? 0) + 1;
    counters.set(key, n);

    const steps = final === "PAUSADO" ? ["OPEN", "VIEWED", "IN_SERVICE"] : final === "CANCELADO" ? ["OPEN"] : flow.slice(0, flow.indexOf(final) + 1);
    const times = { OPEN: openedAt };
    let t = openedAt;
    for (const s of steps.slice(1)) { t = plusMin(t, 10 + Math.floor(rand() * (s === "COMPLETED" ? 600 : 90))); times[s] = t; }
    const assigned = steps.length > 1;
    const texts = descriptions[sub.category.name] ?? ["Preciso de ajuda com o sistema."];

    const ticket = await prisma.ticket.create({
      data: {
        ticketNumber: `${key}-${String(n).padStart(4, "0")}`,
        trackToken: crypto.randomBytes(16).toString("hex"),
        requesterName: requester.name, requesterCpf: requester.cpf, requesterEmail: requester.email,
        department: dept.name, departmentId: dept.id,
        categoryId: sub.categoryId, subcategoryId: sub.id,
        freeTextDescription: pick(texts),
        nucleoResponsavel: nucleo, unitId: units[nucleo]?.id ?? null,
        status: final, priority: pick(["LOW", "MEDIUM", "MEDIUM", "MEDIUM", "HIGH", "URGENT"]),
        presential: sub.requiresPresential, requiresCauseSolution: sub.requiresCauseSolution,
        openedById: requester.id, assignedTechId: assigned ? tech.id : null,
        openedAt, viewedAt: times.VIEWED ?? null, inServiceAt: times.IN_SERVICE ?? null, completedAt: times.COMPLETED ?? null,
        cause: final === "COMPLETED" ? "Configuração incorreta identificada no atendimento." : null,
        solution: final === "COMPLETED" ? "Ajuste realizado e testado com o solicitante." : null,
        pauseNote: final === "PAUSADO" ? "Aguardando peça de reposição." : null,
        pausedAt: final === "PAUSADO" ? plusMin(t, 30) : null,
        previousStatus: final === "PAUSADO" ? "IN_SERVICE" : null,
        cancelNote: final === "CANCELADO" ? "Aberto em duplicidade." : null,
      },
    });
    let prev = null;
    for (const s of steps) {
      await prisma.ticketHistory.create({
        data: { ticketId: ticket.id, fromStatus: prev, toStatus: s, actorId: s === "OPEN" ? requester.id : tech.id, createdAt: times[s] },
      });
      prev = s;
    }
    if (final === "PAUSADO" || final === "CANCELADO") {
      await prisma.ticketHistory.create({ data: { ticketId: ticket.id, fromStatus: prev, toStatus: final, actorId: tech.id, createdAt: plusMin(t, 30) } });
    }
    if (assigned && i % 3 === 0) {
      await prisma.ticketMessage.create({ data: { ticketId: ticket.id, fromUser: true, content: "Estou na sala até as 17h, pode vir quando quiser.", createdAt: plusMin(openedAt, 5) } });
      await prisma.ticketMessage.create({ data: { ticketId: ticket.id, fromUser: false, content: "Combinado, passo aí em seguida.", createdAt: plusMin(openedAt, 12) } });
    }
    created.push(ticket);
  }

  for (const [key, n] of counters) {
    const date = new Date(`${key.slice(0, 4)}-${key.slice(4, 6)}-${key.slice(6)}T00:00:00Z`);
    await prisma.dailyCounter.upsert({ where: { date }, create: { date, ticketCount: n }, update: { ticketCount: n } });
  }

  const types = [];
  for (const [i, [name, color]] of [["Recolhimento de equipamento", "#f59e0b"], ["Manutenção de computador", "#6366f1"], ["Entrega de equipamento", "#10b981"], ["Visita técnica", "#0ea5e9"]].entries()) {
    types.push(await prisma.workOrderType.create({ data: { name, color, sortOrder: i } }));
  }
  const osPlan = ["CONCLUIDA", "CONCLUIDA", "EM_ANDAMENTO", "EM_ANDAMENTO", "ABERTA", "ABERTA", "CONCLUIDA", "CANCELADA"];
  for (const [i, status] of osPlan.entries()) {
    const ticket = created[i * 3];
    const date = at(1 + i * 2, 10);
    const tech = pick(techs);
    const os = await prisma.workOrder.create({
      data: {
        osNumber: `OS-${ymd(date)}-${String(i + 1).padStart(3, "0")}`,
        tipoId: types[i % types.length].id, status, createdById: tech.id, unitId: tech.unitId,
        problema: ticket.freeTextDescription, solucao: status === "CONCLUIDA" ? "Equipamento revisado e devolvido." : null,
        createdAt: date,
      },
    });
    await prisma.osTecnico.create({ data: { osId: os.id, userId: tech.id } });
    await prisma.ticketWorkOrder.create({ data: { ticketId: ticket.id, workOrderId: os.id } });
  }

  const admin = await prisma.user.findFirst({ where: { role: "ADMIN" } });
  for (const [name, quantity] of [["Mouse USB", 34], ["Teclado ABNT2", 21], ["Cabo de rede Cat6 (3 m)", 80], ["Toner HP 105A", 6], ["Memória DDR4 8 GB", 12], ["SSD 240 GB", 9]]) {
    await prisma.inventoryItem.create({ data: { name, quantity, createdById: admin.id } });
  }

  console.log(`✅ Demonstração aplicada: ${created.length} chamados, ${osPlan.length} OS, ${techs.length} técnicos e ${users.length} usuários.`);
  console.log("Usuários da demonstração entram com a senha Demo@1234.");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
