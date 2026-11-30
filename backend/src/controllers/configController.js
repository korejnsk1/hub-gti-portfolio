import { prisma } from "../config/prisma.js";
import { closeWork } from "../utils/osWork.js";
import { OS_REQUIRE_TEAM_FLAG, OS_WORK_TIME_FLAG } from "../utils/osRules.js";
import { HOSTS_ENABLED_FLAG } from "../utils/hostsModule.js";

const ALLOWED_FLAGS = ["HOME_ALERT_MESSAGE", "FEEDBACK_ENABLED", "EMERGENCY_CONTACT", "MANUAL_TIPS", OS_WORK_TIME_FLAG, OS_REQUIRE_TEAM_FLAG, HOSTS_ENABLED_FLAG];

export async function getAdminFlags(req, res) {
  try {
    const flags = await prisma.configFlag.findMany({ orderBy: { key: "asc" } });
    const db = Object.fromEntries(flags.map((f) => [f.key, f.value]));
    res.json({
      HOME_ALERT_MESSAGE: db.HOME_ALERT_MESSAGE ?? "",
      FEEDBACK_ENABLED:   db.FEEDBACK_ENABLED   ?? (process.env.FEEDBACK_ENABLED === "true" ? "true" : "false"),
      EMERGENCY_CONTACT:  db.EMERGENCY_CONTACT  ?? "",
      MANUAL_TIPS:        db.MANUAL_TIPS        ?? "",
      [OS_WORK_TIME_FLAG]:   db[OS_WORK_TIME_FLAG]   ?? "false",
      [OS_REQUIRE_TEAM_FLAG]: db[OS_REQUIRE_TEAM_FLAG] ?? "false",
      [HOSTS_ENABLED_FLAG]:   db[HOSTS_ENABLED_FLAG]   ?? "false",
    });
  } catch (err) {
    console.error("[configController] getAdminFlags:", err.message);
    res.status(500).json({ error: "Erro ao carregar configurações: " + err.message });
  }
}

export async function setAdminFlags(req, res) {
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body))
    return res.status(400).json({ error: "Body deve ser um objeto { chave: valor }" });

  const ops = Object.entries(body)
    .filter(([k]) => ALLOWED_FLAGS.includes(k))
    .map(([key, value]) =>
      prisma.configFlag.upsert({
        where:  { key },
        update: { value: String(value) },
        create: { key, value: String(value) },
      })
    );

  if (ops.length === 0)
    return res.status(400).json({ error: "Nenhuma flag válida fornecida" });

  try {
    await prisma.$transaction(ops);
    // Desligar o controle de tempo encerra as contagens abertas: ninguém fica preso "trabalhando" numa OS sem o
    // bloco para pausar, e o tempo para de correr. As horas registradas continuam lá para quando religar.
    if (String(body[OS_WORK_TIME_FLAG]) === "false") {
      const osIds = await closeWork(prisma, {}, { reason: "RECURSO", endedById: req.user.id });
      const io = req.app.get("io");
      osIds.forEach((id) => io?.emit("workorder:updated", { id }));
    }
    res.json({ ok: true });
  } catch (err) {
    console.error("[configController] setAdminFlags:", err.message);
    res.status(500).json({ error: "Erro ao salvar configurações: " + err.message });
  }
}
