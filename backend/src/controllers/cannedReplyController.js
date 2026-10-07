import { prisma } from "../config/prisma.js";

// Respostas prontas para as mensagens ao solicitante. Cada técnico tem as suas; o administrador
// também cria respostas compartilhadas, que aparecem para toda a equipe.

const select = { id: true, title: true, text: true, shared: true, ownerId: true };

function parseBody(body, user) {
  const title = String(body?.title ?? "").trim();
  const text = String(body?.text ?? "").trim();
  if (!title || title.length > 80) return { error: "Informe um título de até 80 caracteres" };
  if (!text || text.length > 2000) return { error: "Informe o texto da resposta (até 2000 caracteres)" };
  const shared = body?.shared === true;
  if (shared && user.role !== "ADMIN") return { error: "Só o administrador cria respostas compartilhadas" };
  return { data: { title, text, shared } };
}

export async function listCannedReplies(req, res) {
  const replies = await prisma.cannedReply.findMany({
    where: { OR: [{ shared: true }, { ownerId: req.user.id }] },
    select,
    orderBy: [{ shared: "desc" }, { title: "asc" }],
  });
  res.json(replies);
}

export async function createCannedReply(req, res) {
  const parsed = parseBody(req.body, req.user);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const created = await prisma.cannedReply.create({ data: { ...parsed.data, ownerId: req.user.id }, select });
  res.status(201).json(created);
}

// Dona a resposta pessoal; a compartilhada só o administrador edita ou apaga
async function findEditable(req, res) {
  const reply = await prisma.cannedReply.findUnique({ where: { id: Number(req.params.id) } });
  if (!reply) { res.status(404).json({ error: "Resposta não encontrada" }); return null; }
  const allowed = reply.shared ? req.user.role === "ADMIN" : reply.ownerId === req.user.id;
  if (!allowed) { res.status(403).json({ error: "Sem permissão para alterar esta resposta" }); return null; }
  return reply;
}

export async function updateCannedReply(req, res) {
  const reply = await findEditable(req, res);
  if (!reply) return;
  const parsed = parseBody({ ...req.body, shared: reply.shared }, req.user);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const updated = await prisma.cannedReply.update({ where: { id: reply.id }, data: { title: parsed.data.title, text: parsed.data.text }, select });
  res.json(updated);
}

export async function deleteCannedReply(req, res) {
  const reply = await findEditable(req, res);
  if (!reply) return;
  await prisma.cannedReply.delete({ where: { id: reply.id } });
  res.json({ ok: true });
}
