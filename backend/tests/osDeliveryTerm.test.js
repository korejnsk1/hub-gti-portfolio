import { afterEach, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import { prisma } from "../src/config/prisma.js";
import * as discord from "../src/utils/discordModules.js";
import { authFor, getApp } from "./helpers.js";
import { USERS } from "./setup.js";

async function pendingDelivery(osNumber) {
  const os = await prisma.workOrder.create({
    data: {
      osNumber,
      tipo: { create: { name: "Entrega", requiresDeliveryTerm: true } },
      recipient: { connect: { id: USERS.user.id } },
      deliveryTermStatus: "PENDING",
      assets: {
        create: ["TI", "RH"].map((setor) => ({
          asset: { create: {
            setor, responsavel: USERS.tech.name, assignedUserId: USERS.tech.id,
            allocations: { create: { setor, responsavel: USERS.tech.name } },
          } },
        })),
      },
    },
    include: { assets: true },
  });
  const auth = await authFor("user");
  const io = getApp().get("io");
  vi.spyOn(io, "to").mockReturnThis();
  const emit = vi.spyOn(io, "emit");
  vi.spyOn(discord, "discordOsChanged");
  const accept = () => supertest(getApp()).post(`/api/work-orders/${os.id}/delivery-term`).set(auth);
  const ids = os.assets.map(({ assetId }) => assetId);
  const assets = () => prisma.asset.findMany({
    where: { id: { in: ids } }, orderBy: { id: "asc" },
    include: { allocations: { orderBy: { id: "asc" } } },
  });
  return { os, ids, accept, assets, emit };
}

afterEach(() => vi.restoreAllMocks());

describe("Aceite do termo de entrega", () => {
  it("falha no segundo ativo reverte o aceite, os responsáveis e as alocações sem emitir eventos", async () => {
    const { os, ids, accept, assets, emit } = await pendingDelivery("OS-ROLLBACK");
    const before = await assets();
    let updates = 0;
    prisma.$use(async (params, next) => {
      if (params.model === "Asset" && params.action === "update" && ids.includes(params.args.where.id)) {
        updates += 1;
        if (updates === 2) throw new Error("Falha simulada na segunda transferência");
      }
      return next(params);
    });

    const res = await accept();
    expect(updates).toBe(2);
    expect(res.status).toBe(500);
    expect(await assets()).toEqual(before);
    expect(await prisma.workOrder.findUnique({ where: { id: os.id } })).toMatchObject({
      deliveryTermStatus: "PENDING", deliveryTermDecidedAt: null,
    });
    expect(emit).not.toHaveBeenCalled();
    expect(discord.discordOsChanged).not.toHaveBeenCalled();
    expect((await accept()).status).toBe(200);
  });

  it("dois aceites simultâneos transferem cada ativo e notificam uma única vez", async () => {
    const { os, accept, assets, emit } = await pendingDelivery("OS-DUPLO");
    const results = await Promise.all([accept(), accept()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    const { body } = results.find((r) => r.status === 200);
    expect(body.deliveryTermStatus).toBe("APPROVED");
    expect(body.deliveryTermDecidedAt).toBeTruthy();
    expect(body.assets.map((a) => a.responsavel)).toEqual([USERS.user.name, USERS.user.name]);
    for (const asset of await assets()) {
      expect(asset).toMatchObject({ assignedUserId: USERS.user.id, responsavel: USERS.user.name });
      expect(asset.allocations).toMatchObject([
        { endedAt: new Date(body.deliveryTermDecidedAt) },
        { workOrderId: os.id, setor: asset.setor, responsavel: USERS.user.name, createdById: USERS.user.id, endedAt: null },
      ]);
    }
    expect(emit.mock.calls.map(([event]) => event)).toEqual(["workorder:delivery-term-decided", "workorder:updated"]);
    expect(discord.discordOsChanged).toHaveBeenCalledTimes(1);
  });
});
