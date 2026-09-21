// Itens do estoque vinculados a uma OS de Evento — empréstimo temporário (sai e depois
// volta), diferente do fluxo de entrega/recolhimento permanente (inventoryUnitIds/
// inventoryItemQuantities em createWorkOrder, que promove o item a um Asset novo).
// Um técnico/admin busca itens do estoque, vincula (baixa o estoque na hora), pode
// editar a lista depois (tudo auditado em WorkOrderInventoryItemHistory) e, antes de
// concluir a OS, precisa passar pelo passo de devolução (ver submitItemReturn e o gate
// em transitionWorkOrder).
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { saveItemReturnPhotos } from "../utils/osDeliveryPhoto.js";
import { formatOs, osInclude } from "./workOrderController.js";

async function loadFullOs(id) {
  return prisma.workOrder.findUnique({ where: { id }, include: osInclude });
}

const addItemsSchema = z.object({
  items: z.array(z.object({
    itemId:   z.number().int().positive(),
    quantity: z.number().int().positive(),
  })).min(1),
});

export async function addRequestedItems(req, res) {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
    const parsed = addItemsSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", details: parsed.error.issues });

    const os = await prisma.workOrder.findUnique({ where: { id }, include: { tipo: true } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });
    if (os.tipo?.name !== "Evento") {
      return res.status(400).json({ error: "Vínculo de itens do estoque só é permitido em OS de Evento" });
    }
    if (["CONCLUIDA", "CANCELADA"].includes(os.status)) {
      return res.status(400).json({ error: "Não é possível vincular itens a uma OS finalizada" });
    }

    // Soma quantidades repetidas do mesmo item no mesmo request
    const merged = Object.values(
      parsed.data.items.reduce((acc, r) => {
        acc[r.itemId] = { itemId: r.itemId, quantity: (acc[r.itemId]?.quantity ?? 0) + r.quantity };
        return acc;
      }, {}),
    );

    const itemIds = merged.map((m) => m.itemId);
    const foundCount = await prisma.inventoryItem.count({ where: { id: { in: itemIds }, status: "ATIVO" } });
    if (foundCount !== itemIds.length) {
      return res.status(400).json({ error: "Um ou mais itens de estoque não foram encontrados ou estão inativos" });
    }
    // Empréstimo de Evento só sabe baixar por quantidade — itens controlados por tombo/
    // unidade individual não têm como ser selecionados aqui (não há escolha de unidade
    // nesse fluxo), então decrementar `quantity` deles ficaria incorreto e silencioso.
    const unitsTrackedCount = await prisma.inventoryItem.count({ where: { id: { in: itemIds }, trackingMode: "UNITS" } });
    if (unitsTrackedCount > 0) {
      return res.status(400).json({ error: "Itens controlados por tombo/unidade não podem ser vinculados a uma OS de Evento — use a entrega/recolhimento normal" });
    }

    try {
      await prisma.$transaction(async (tx) => {
        for (const { itemId, quantity } of merged) {
          const guard = await tx.inventoryItem.updateMany({
            where: { id: itemId, quantity: { gte: quantity } },
            data:  { quantity: { decrement: quantity } },
          });
          if (guard.count !== 1) throw new Error(`ITEM_INSUFFICIENT:${itemId}`);
          const item = await tx.inventoryItem.findUnique({ where: { id: itemId } });

          // Reaproveita uma linha ativa e ainda não resolvida do mesmo item (evita duplicar
          // a mesma linha várias vezes na lista quando o item é adicionado de novo).
          const existing = await tx.workOrderInventoryItem.findFirst({
            where: { workOrderId: id, inventoryItemId: itemId, removedAt: null, returnedAt: null },
          });

          let row;
          let action = "ADDED";
          let previousQuantity = null;
          if (existing) {
            row = await tx.workOrderInventoryItem.update({
              where: { id: existing.id },
              data:  { quantity: existing.quantity + quantity },
            });
            action = "QUANTITY_CHANGED";
            previousQuantity = existing.quantity;
          } else {
            row = await tx.workOrderInventoryItem.create({
              data: { workOrderId: id, inventoryItemId: itemId, quantity, addedById: req.user.id },
            });
          }

          await tx.inventoryMovement.create({
            data: {
              itemId, type: "SAIDA", quantity,
              note:        `${os.osNumber} — ${item.name} (Evento)`,
              createdById: req.user.id,
              workOrderId: id,
            },
          });

          await tx.workOrderInventoryItemHistory.create({
            data: {
              workOrderId:      id,
              requestedItemId:  row.id,
              inventoryItemId:  itemId,
              itemNameSnapshot: item.name,
              action,
              quantity:         row.quantity,
              previousQuantity,
              actorId:          req.user.id,
            },
          });
        }
      });
    } catch (err) {
      if (typeof err.message === "string" && err.message.startsWith("ITEM_INSUFFICIENT:")) {
        return res.status(400).json({ error: "Quantidade insuficiente em estoque para um ou mais itens selecionados" });
      }
      throw err;
    }

    const updated = await loadFullOs(id);
    req.app.get("io")?.emit("workorder:updated", { id });
    res.status(201).json(formatOs(updated));
  } catch (e) {
    console.error("addRequestedItems:", e);
    res.status(500).json({ error: "Erro ao vincular itens do estoque" });
  }
}

const updateQtySchema = z.object({ quantity: z.number().int().positive() });

export async function updateRequestedItemQuantity(req, res) {
  try {
    const id    = Number(req.params.id);
    const rowId = Number(req.params.rowId);
    if (isNaN(id) || isNaN(rowId)) return res.status(400).json({ error: "ID inválido" });
    const parsed = updateQtySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Quantidade inválida" });

    const os = await prisma.workOrder.findUnique({ where: { id } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });
    if (["CONCLUIDA", "CANCELADA"].includes(os.status)) {
      return res.status(400).json({ error: "Não é possível editar itens de uma OS finalizada" });
    }

    const row = await prisma.workOrderInventoryItem.findFirst({
      where:   { id: rowId, workOrderId: id, removedAt: null, returnedAt: null },
      include: { inventoryItem: true },
    });
    if (!row) return res.status(404).json({ error: "Item vinculado não encontrado ou já resolvido" });

    const newQty = parsed.data.quantity;
    const diff   = newQty - row.quantity; // >0 precisa tirar mais do estoque, <0 devolve a diferença

    if (diff !== 0) {
      try {
        await prisma.$transaction(async (tx) => {
          if (diff > 0) {
            const guard = await tx.inventoryItem.updateMany({
              where: { id: row.inventoryItemId, quantity: { gte: diff } },
              data:  { quantity: { decrement: diff } },
            });
            if (guard.count !== 1) throw new Error("ITEM_INSUFFICIENT");
            await tx.inventoryMovement.create({
              data: {
                itemId: row.inventoryItemId, type: "SAIDA", quantity: diff,
                note: `${os.osNumber} — ${row.inventoryItem.name} (ajuste Evento)`,
                createdById: req.user.id, workOrderId: id,
              },
            });
          } else {
            await tx.inventoryItem.update({ where: { id: row.inventoryItemId }, data: { quantity: { increment: -diff } } });
            await tx.inventoryMovement.create({
              data: {
                itemId: row.inventoryItemId, type: "ENTRADA", quantity: -diff,
                note: `${os.osNumber} — ${row.inventoryItem.name} (ajuste Evento)`,
                createdById: req.user.id, workOrderId: id,
              },
            });
          }

          await tx.workOrderInventoryItem.update({ where: { id: rowId }, data: { quantity: newQty } });

          await tx.workOrderInventoryItemHistory.create({
            data: {
              workOrderId: id, requestedItemId: rowId, inventoryItemId: row.inventoryItemId,
              itemNameSnapshot: row.inventoryItem.name, action: "QUANTITY_CHANGED",
              quantity: newQty, previousQuantity: row.quantity, actorId: req.user.id,
            },
          });
        });
      } catch (err) {
        if (err.message === "ITEM_INSUFFICIENT") {
          return res.status(400).json({ error: "Quantidade insuficiente em estoque para aumentar este item" });
        }
        throw err;
      }
    }

    const updated = await loadFullOs(id);
    req.app.get("io")?.emit("workorder:updated", { id });
    res.json(formatOs(updated));
  } catch (e) {
    console.error("updateRequestedItemQuantity:", e);
    res.status(500).json({ error: "Erro ao atualizar quantidade do item" });
  }
}

export async function removeRequestedItem(req, res) {
  try {
    const id    = Number(req.params.id);
    const rowId = Number(req.params.rowId);
    if (isNaN(id) || isNaN(rowId)) return res.status(400).json({ error: "ID inválido" });

    const os = await prisma.workOrder.findUnique({ where: { id } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });
    if (["CONCLUIDA", "CANCELADA"].includes(os.status)) {
      return res.status(400).json({ error: "Não é possível remover itens de uma OS finalizada" });
    }

    const row = await prisma.workOrderInventoryItem.findFirst({
      where:   { id: rowId, workOrderId: id, removedAt: null, returnedAt: null },
      include: { inventoryItem: true },
    });
    if (!row) return res.status(404).json({ error: "Item vinculado não encontrado ou já resolvido" });

    await prisma.$transaction(async (tx) => {
      await tx.inventoryItem.update({ where: { id: row.inventoryItemId }, data: { quantity: { increment: row.quantity } } });
      await tx.inventoryMovement.create({
        data: {
          itemId: row.inventoryItemId, type: "ENTRADA", quantity: row.quantity,
          note: `${os.osNumber} — ${row.inventoryItem.name} (removido do Evento)`,
          createdById: req.user.id, workOrderId: id,
        },
      });
      await tx.workOrderInventoryItem.update({ where: { id: rowId }, data: { removedAt: new Date(), removedById: req.user.id } });
      await tx.workOrderInventoryItemHistory.create({
        data: {
          workOrderId: id, requestedItemId: rowId, inventoryItemId: row.inventoryItemId,
          itemNameSnapshot: row.inventoryItem.name, action: "REMOVED", quantity: row.quantity, actorId: req.user.id,
        },
      });
    });

    const updated = await loadFullOs(id);
    req.app.get("io")?.emit("workorder:updated", { id });
    res.json(formatOs(updated));
  } catch (e) {
    console.error("removeRequestedItem:", e);
    res.status(500).json({ error: "Erro ao remover item vinculado" });
  }
}

const returnSchema = z.object({
  resolutions: z.array(z.object({
    rowId:    z.number().int().positive(),
    returned: z.boolean(),
    note:     z.string().trim().max(500).optional().nullable(),
  })).min(1),
  photos: z.array(z.string()).min(1).max(5),
});

// POST /work-orders/:id/inventory-items/return — devolução de itens de uma OS de Evento.
// Exige que TODAS as linhas ainda pendentes (removedAt null, returnedAt null) sejam
// resolvidas de uma vez (devolvida ou não, com nota) e entre 1 e 5 fotos. Cria uma
// WorkOrderItemReturn ("rodada" de devolução, com as fotos) e resolve cada linha —
// devolvidas incrementam o estoque de volta (ENTRADA); não devolvidas ficam com o
// estoque baixado e a nota registrada, sem travar a OS para sempre.
export async function submitItemReturn(req, res) {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });
    const parsed = returnSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", details: parsed.error.issues });
    const { resolutions, photos } = parsed.data;

    for (const r of resolutions) {
      if (!r.returned && !r.note?.trim()) {
        return res.status(400).json({ error: "Informe uma observação para cada item não devolvido" });
      }
    }

    const os = await prisma.workOrder.findUnique({ where: { id }, include: { tipo: true } });
    if (!os) return res.status(404).json({ error: "OS não encontrada" });
    if (os.tipo?.name !== "Evento") {
      return res.status(400).json({ error: "Devolução de itens só se aplica a OS de Evento" });
    }
    if (["CONCLUIDA", "CANCELADA"].includes(os.status)) {
      return res.status(400).json({ error: "Não é possível registrar devolução em uma OS finalizada" });
    }

    const activeRows = await prisma.workOrderInventoryItem.findMany({
      where:   { workOrderId: id, removedAt: null, returnedAt: null },
      include: { inventoryItem: true },
    });
    if (activeRows.length === 0) {
      return res.status(400).json({ error: "Não há itens pendentes de devolução nesta OS" });
    }
    const resolutionByRow = new Map(resolutions.map((r) => [r.rowId, r]));
    const missing = activeRows.filter((row) => !resolutionByRow.has(row.id));
    if (missing.length > 0) {
      return res.status(400).json({ error: "Todos os itens pendentes precisam ser marcados (devolvidos ou não) antes de enviar" });
    }

    const photoFilenames = await saveItemReturnPhotos(photos, id);
    if (!photoFilenames) {
      return res.status(400).json({ error: "Uma ou mais fotos são inválidas. Envie imagens em formato PNG, JPEG ou WEBP." });
    }

    await prisma.$transaction(async (tx) => {
      const returnEvent = await tx.workOrderItemReturn.create({
        data: { workOrderId: id, photos: photoFilenames, createdById: req.user.id },
      });

      for (const row of activeRows) {
        const resolution = resolutionByRow.get(row.id);

        if (resolution.returned) {
          await tx.inventoryItem.update({ where: { id: row.inventoryItemId }, data: { quantity: { increment: row.quantity } } });
          await tx.inventoryMovement.create({
            data: {
              itemId: row.inventoryItemId, type: "ENTRADA", quantity: row.quantity,
              note: `${os.osNumber} — devolução — ${row.inventoryItem.name}`,
              createdById: req.user.id, workOrderId: id,
            },
          });
        }

        await tx.workOrderInventoryItem.update({
          where: { id: row.id },
          data: {
            returnedAt:       new Date(),
            returned:         resolution.returned,
            returnedQuantity: resolution.returned ? row.quantity : 0,
            returnNote:       resolution.note?.trim() || null,
            returnEventId:    returnEvent.id,
          },
        });

        await tx.workOrderInventoryItemHistory.create({
          data: {
            workOrderId: id, requestedItemId: row.id, inventoryItemId: row.inventoryItemId,
            itemNameSnapshot: row.inventoryItem.name,
            action:   resolution.returned ? "RETURNED" : "NOT_RETURNED",
            quantity: resolution.returned ? row.quantity : 0,
            note:     resolution.note?.trim() || null,
            actorId:  req.user.id,
          },
        });
      }
    });

    const updated = await loadFullOs(id);
    req.app.get("io")?.emit("workorder:updated", { id });
    res.json(formatOs(updated));
  } catch (e) {
    console.error("submitItemReturn:", e);
    res.status(500).json({ error: "Erro ao registrar devolução dos itens" });
  }
}
