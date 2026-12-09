import { prisma } from "../config/prisma.js";
import { effectiveRole } from "./sector.js";

// Salas do socket. Ninguém recebe evento de chamado só por estar logado:
//  · user:<id>  — a própria pessoa (avisos, o próprio cadastro, os chamados que abriu);
//  · staff      — equipe da GTI (técnicos e ADMIN; técnico de módulo de setor fica de fora);
//  · chefe      — chefes de setor e o chefe da GTI (aprovações e o acompanhamento do setor).
export const STAFF_ROOM = "staff";
export const CHEFE_ROOM = "chefe";
export const userRoom = (id) => `user:${id}`;

export async function roomsFor(userId) {
  const user = await prisma.user.findUnique({
    where: { id: Number(userId) },
    select: { id: true, role: true, sector: true, active: true, isGtiChief: true },
  });
  if (!user || !user.active) return [];
  const rooms = [userRoom(user.id)];
  const role = effectiveRole(user);
  if (role === "TECHNICIAN" || role === "ADMIN") rooms.push(STAFF_ROOM);
  if (role === "CHEFE_SETOR" || user.isGtiChief) rooms.push(CHEFE_ROOM);
  return rooms;
}

// Papel, lotação ou chefia mudou: as conexões abertas da pessoa trocam de sala na hora
export async function resyncRooms(io, userId) {
  if (!io) return;
  try {
    const rooms = await roomsFor(userId);
    const sockets = await io.in(userRoom(userId)).fetchSockets();
    for (const s of sockets) {
      if (rooms.length === 0) { s.disconnect(true); continue; }
      for (const r of s.rooms) if (r !== s.id && !rooms.includes(r)) s.leave(r);
      s.join(rooms);
    }
  } catch (err) {
    console.error("[socket] salas:", err.message);
  }
}

export function ticketRooms(openedById) {
  const rooms = [STAFF_ROOM, CHEFE_ROOM];
  if (openedById) rooms.push(userRoom(openedById));
  return rooms;
}

// Evento de chamado: equipe, chefes e quem abriu. Sem openedById, busca pelo id do payload
// (ticketId ou id). Nunca lança: avisar não pode derrubar a ação que gerou o aviso.
export async function emitTicket(io, event, payload = {}, openedById) {
  if (!io) return;
  try {
    let requester = openedById;
    const id = payload.ticketId ?? payload.id;
    if (requester === undefined && id) {
      requester = (await prisma.ticket.findUnique({ where: { id: Number(id) }, select: { openedById: true } }))?.openedById ?? null;
    }
    io.to(ticketRooms(requester)).emit(event, payload);
  } catch (err) {
    console.error("[socket]", event, err.message);
  }
}
