import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { saveCatalogPhoto, catalogPhotoUrl, deleteCatalogPhoto } from "../utils/catalogPhoto.js";
import { extractInventoryRequests } from "../utils/inventoryRequests.js";

const assetSchema = z.object({
  tombo:         z.string().min(1).max(100).trim().nullish(),
  hostname:      z.string().max(200).trim().nullish(),
  status:        z.enum(["ATIVO", "INATIVO", "MANUTENCAO", "RECOLHIDO"]).default("ATIVO"),
  setor:         z.string().max(200).trim().nullable().optional(),
  responsavel:   z.string().max(200).trim().nullable().optional(),
  notes:         z.string().max(2000).trim().nullable().optional(),
  subcategoryId: z.number().int().positive(),
  attributes:    z.record(z.unknown()).default({}),
  quantity:         z.coerce.number().int().min(1).max(500).default(1),
  availableInStock: z.coerce.boolean().default(false),
  inventoryItemId:  z.number().int().positive().nullable().optional(),
});

const allocSchema = z.object({
  setor:       z.string().max(200).trim().nullable().optional(),
  responsavel: z.string().max(200).trim().nullable().optional(),
  notes:       z.string().max(1000).trim().nullable().optional(),
  status:      z.enum(["ATIVO", "INATIVO", "MANUTENCAO", "RECOLHIDO"]).optional(),
});

const subcategoryInclude = {
  subcategory: {
    include: {
      category: { include: { department: true } },
    },
  },
};

const include = {
  createdBy:    { select: { id: true, name: true } },
  assignedUser: { select: { id: true, name: true } },
  ticket:       { select: { id: true, ticketNumber: true } },
  inventoryItem: { select: { id: true, name: true } },
  allocations: {
    orderBy:  { startedAt: "desc" },
    include:  { createdBy: { select: { id: true, name: true } } },
  },
  workOrderLinks: {
    orderBy: { createdAt: "desc" },
    take:    20,
    include: {
      workOrder: {
        include: {
          tipo:  { select: { id: true, name: true, color: true } },
          flags: { where: { resolvedAt: null }, orderBy: { createdAt: "asc" }, include: { type: { select: { color: true } } } },
        },
      },
    },
  },
  _count: { select: { allocations: true } },
  ...subcategoryInclude,
};

// Resolve a foto efetiva do item: a própria, ou herdada do nível mais próximo da
// hierarquia (subcategoria > categoria > departamento) que tiver uma foto definida.
function effectivePhotoUrl(a) {
  if (a.photo) return catalogPhotoUrl("item", a.id, a.photo);
  const sub = a.subcategory;
  if (sub?.photo) return catalogPhotoUrl("subcategory", sub.id, sub.photo);
  if (sub?.category?.photo) return catalogPhotoUrl("category", sub.category.id, sub.category.photo);
  if (sub?.category?.department?.photo) return catalogPhotoUrl("department", sub.category.department.id, sub.category.department.photo);
  return null;
}

function fmtSubcategoryChain(sub) {
  if (!sub) return null;
  return {
    id: sub.id,
    name: sub.name,
    fields: sub.fields ?? [],
    category: sub.category ? {
      id: sub.category.id,
      name: sub.category.name,
      department: sub.category.department ? { id: sub.category.department.id, name: sub.category.department.name } : null,
    } : null,
  };
}

function fmt(a) {
  return {
    id:              a.id,
    tombo:           a.tombo,
    hostname:        a.hostname,
    cpu:             a.cpu,
    ram:             a.ram,
    storage:         a.storage,
    operatingSystem: a.operatingSystem,
    status:          a.status,
    setor:           a.setor,
    responsavel:     a.responsavel,
    notes:           a.notes,
    subcategory:     fmtSubcategoryChain(a.subcategory),
    attributes:      a.attributes ?? {},
    photo:           a.photo ?? null,
    photoUrl:        effectivePhotoUrl(a),
    createdAt:       a.createdAt,
    updatedAt:       a.updatedAt,
    createdBy:       a.createdBy ?? null,
    assignedUser:    a.assignedUser ?? null,
    ticket:          a.ticket ?? null,
    inventoryItem:   a.inventoryItem ?? null,
    allocations:     a.allocations ?? [],
    allocationCount: a._count?.allocations ?? 0,
    workOrders:      (a.workOrderLinks ?? []).map((link) => ({
      id:        link.workOrder.id,
      osNumber:  link.workOrder.osNumber,
      status:    link.workOrder.status,
      tipo:      link.workOrder.tipo ? { id: link.workOrder.tipo.id, name: link.workOrder.tipo.name, color: link.workOrder.tipo.color } : null,
      createdAt: link.workOrder.createdAt,
      flags:     (link.workOrder.flags ?? []).map((f) => ({ id: f.id, label: f.label, color: f.type?.color ?? "#f59e0b", createdAt: f.createdAt })),
    })),
    // Flags ativas — só das OS's ainda em andamento (ABERTA/EM_ANDAMENTO), para o item
    // no Parqueamento mostrar apenas o que está de fato pendente agora, não histórico.
    flags: (a.workOrderLinks ?? [])
      .filter((link) => ["ABERTA", "EM_ANDAMENTO"].includes(link.workOrder.status))
      .flatMap((link) => (link.workOrder.flags ?? []).map((f) => ({
        id:        f.id,
        label:     f.label,
        color:     f.type?.color ?? "#f59e0b",
        createdAt: f.createdAt,
        osNumber:  link.workOrder.osNumber,
        workOrderId: link.workOrder.id,
      }))),
  };
}

function validateAttributes(subcategory, attributes) {
  const fields = Array.isArray(subcategory.fields) ? subcategory.fields : [];
  for (const field of fields) {
    if (!field.required) continue;
    const val = attributes?.[field.key];
    const isEmpty = val === undefined || val === null || val === ""
      || (Array.isArray(val) && val.length === 0);
    if (isEmpty) return `Campo "${field.label}" é obrigatório`;
  }
  return null;
}

// GET /api/assets/attribute-suggestions?key=marca — valores já digitados nesse campo em
// QUALQUER subcategoria (a chave é a mesma se o label do campo foi digitado igual, ex:
// "Marca" em Notebook e em Monitor), pra sugerir autopreenchimento tipo "DELL" ao digitar
// "D" num item de categoria totalmente diferente. Dataset pequeno (poucas centenas de
// ativos) — mais simples e robusto filtrar/deduplicar em JS do que brigar com filtro de
// JSON path do Prisma no MySQL.
export async function getAttributeSuggestions(req, res) {
  const key = String(req.query.key || "");
  if (!/^[a-zA-Z0-9_]+$/.test(key)) return res.status(400).json({ error: "Chave de campo inválida" });

  const rows = await prisma.asset.findMany({
    where: { attributes: { not: null } },
    select: { attributes: true },
    take: 5000,
  });

  const values = new Set();
  for (const row of rows) {
    const v = row.attributes?.[key];
    if (typeof v === "string" && v.trim()) values.add(v.trim());
  }
  res.json([...values].sort((a, b) => a.localeCompare(b, "pt-BR")));
}

// Filtros da listagem. `status` e `catalog` podem ser desligados: os contadores do Parqueamento
// precisam do mesmo filtro menos um deles (contagem por status ignora o status escolhido; a por
// subcategoria ignora a navegação do catálogo).
function buildAssetWhere(query, { status = true, catalog = true } = {}) {
  const { status: st, search, departmentId, categoryId, subcategoryId, setor, assignedUserId } = query;
  const where = {};
  if (status && st) where.status = st;
  if (assignedUserId && !isNaN(Number(assignedUserId))) where.assignedUserId = Number(assignedUserId);
  if (catalog) {
    if (subcategoryId && !isNaN(Number(subcategoryId))) {
      where.subcategoryId = Number(subcategoryId);
    } else if (categoryId && !isNaN(Number(categoryId))) {
      where.subcategory = { categoryId: Number(categoryId) };
    } else if (departmentId && !isNaN(Number(departmentId))) {
      where.subcategory = { category: { departmentId: Number(departmentId) } };
    }
  }
  if (setor) where.setor = { contains: setor.trim() };
  if (search) {
    const s = search.trim();
    where.OR = [
      { tombo:       { contains: s } },
      { hostname:    { contains: s } },
      { setor:       { contains: s } },
      { responsavel: { contains: s } },
      { cpu:         { contains: s } },
    ];
  }
  return where;
}

// GET /assets/counts — totais para o resumo e para as abas do catálogo do Parqueamento:
//  byStatus: por status, no recorte atual do catálogo, busca e setor (ignora o status escolhido);
//  bySubcategory: por subcategoria, com o status/busca/setor escolhidos (ignora o catálogo).
export async function assetCounts(req, res) {
  const [statusRows, subRows] = await Promise.all([
    prisma.asset.groupBy({ by: ["status"], where: buildAssetWhere(req.query, { status: false }), _count: { _all: true } }),
    prisma.asset.groupBy({ by: ["subcategoryId"], where: buildAssetWhere(req.query, { catalog: false }), _count: { _all: true } }),
  ]);
  const byStatus = { ATIVO: 0, MANUTENCAO: 0, RECOLHIDO: 0, INATIVO: 0 };
  for (const r of statusRows) byStatus[r.status] = r._count._all;
  const bySubcategory = {};
  for (const r of subRows) bySubcategory[r.subcategoryId] = r._count._all;
  res.json({ byStatus, bySubcategory, total: Object.values(byStatus).reduce((a, b) => a + b, 0) });
}

export async function listAssets(req, res) {
  const { page = "1", limit = "50" } = req.query;
  const skip = (Number(page) - 1) * Number(limit);
  const where = buildAssetWhere(req.query);

  const [total, assets] = await Promise.all([
    prisma.asset.count({ where }),
    prisma.asset.findMany({
      where,
      skip,
      take: Number(limit),
      orderBy: { tombo: "asc" },
      include: {
        createdBy:     { select: { id: true, name: true } },
        assignedUser:  { select: { id: true, name: true } },
        ticket:        { select: { id: true, ticketNumber: true } },
        _count: { select: { allocations: true } },
        // Só OS's ativas com flag — leve o bastante pra não pesar a listagem, mas
        // suficiente pro fmt() computar `flags` (badge no card do Parqueamento).
        workOrderLinks: {
          where: { workOrder: { status: { in: ["ABERTA", "EM_ANDAMENTO"] } } },
          select: {
            workOrder: {
              select: {
                id: true, osNumber: true, status: true,
                flags: { where: { resolvedAt: null }, select: { id: true, label: true, createdAt: true, type: { select: { color: true } } } },
              },
            },
          },
        },
        ...subcategoryInclude,
      },
    }),
  ]);

  res.json({ total, assets: assets.map((a) => fmt({ ...a, allocations: [] })) });
}

export async function getAsset(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

  const asset = await prisma.asset.findUnique({ where: { id }, include });
  if (!asset) return res.status(404).json({ error: "Ativo não encontrado" });
  res.json(fmt(asset));
}

export async function createAsset(req, res) {
  const parsed = assetSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", details: parsed.error.issues });

  // inventoryItemId não é aceito na criação — vincular a um item de estoque existente
  // (ou criar um novo) só faz sentido depois que o ativo já existe, via
  // updateAsset/createInventoryItemForAsset (ver "Vincular ao Estoque" no Parqueamento).
  const { tombo, setor, responsavel, subcategoryId, attributes, quantity, availableInStock, inventoryItemId: _ignored, ...rest } = parsed.data;

  const subcategory = await prisma.assetSubcategory.findUnique({ where: { id: subcategoryId } });
  if (!subcategory) return res.status(400).json({ error: "Subcategoria não encontrada" });

  const fieldError = validateAttributes(subcategory, attributes);
  if (fieldError) return res.status(400).json({ error: fieldError });

  // Cadastro em lote (quantidade > 1): Tombo/Hostname são identificadores únicos por unidade,
  // então ficam bloqueados — cada unidade do lote entra sem eles (podem ser preenchidos depois
  // individualmente, se necessário).
  if (quantity > 1) {
    rest.tombo = null;
    rest.hostname = null;
  } else if (tombo) {
    const dup = await prisma.asset.findUnique({ where: { tombo } });
    if (dup) return res.status(400).json({ error: `Tombo "${tombo}" já está cadastrado` });
  }
  const effectiveTombo = quantity > 1 ? null : (tombo ?? null);

  const result = await prisma.$transaction(async (tx) => {
    const createdAssets = [];
    for (let i = 0; i < quantity; i++) {
      const a = await tx.asset.create({
        data: {
          tombo: effectiveTombo, setor: setor ?? null, responsavel: responsavel ?? null,
          subcategoryId, attributes, ...rest, createdById: req.user.id,
        },
        include,
      });
      if (setor || responsavel) {
        await tx.assetAllocation.create({
          data: { assetId: a.id, setor: setor ?? null, responsavel: responsavel ?? null, createdById: req.user.id },
        });
      }
      createdAssets.push(a);
    }

    if (availableInStock) {
      const invItem = await tx.inventoryItem.create({
        data: {
          name: rest.hostname || subcategory.name,
          unitMeasure: "un",
          quantity,
          requestable: true,
          defaultAssetSubcategoryId: subcategoryId,
          createdById: req.user.id,
        },
      });
      // Vincula cada unidade recém-criada ao item de estoque — sem isso o Parqueamento e
      // o Estoque ficavam desconectados (mesmo nome, sem relação real), e a origem não
      // aparecia no card "Origem" do ativo.
      await tx.asset.updateMany({
        where: { id: { in: createdAssets.map((a) => a.id) } },
        data:  { inventoryItemId: invItem.id },
      });
    }

    if (availableInStock || (quantity === 1 && (setor || responsavel))) {
      const updated = await tx.asset.findMany({ where: { id: { in: createdAssets.map((a) => a.id) } }, include });
      return updated;
    }
    return createdAssets;
  });

  if (quantity > 1) {
    return res.status(201).json({ count: result.length, assets: result.map(fmt) });
  }
  res.status(201).json(fmt(result[0]));
}

export async function updateAsset(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

  const existing = await prisma.asset.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Ativo não encontrado" });

  const parsed = assetSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Dados inválidos", details: parsed.error.issues });

  const data = parsed.data;

  const effectiveSubcategoryId = data.subcategoryId !== undefined ? data.subcategoryId : existing.subcategoryId;
  const newAttributes = (data.attributes !== undefined || data.subcategoryId !== undefined)
    ? { ...(existing.attributes ?? {}), ...(data.attributes ?? {}) }
    : undefined;

  if (effectiveSubcategoryId) {
    const subcategory = await prisma.assetSubcategory.findUnique({ where: { id: effectiveSubcategoryId } });
    if (!subcategory) return res.status(400).json({ error: "Subcategoria não encontrada" });
    const fieldError = validateAttributes(subcategory, newAttributes ?? existing.attributes ?? {});
    if (fieldError) return res.status(400).json({ error: fieldError });
  }

  if (data.inventoryItemId !== undefined && data.inventoryItemId !== null) {
    const item = await prisma.inventoryItem.findUnique({ where: { id: data.inventoryItemId } });
    if (!item) return res.status(400).json({ error: "Item de estoque não encontrado" });
  }

  if (data.tombo && data.tombo !== existing.tombo) {
    const dup = await prisma.asset.findUnique({ where: { tombo: data.tombo } });
    if (dup) return res.status(400).json({ error: `Tombo "${data.tombo}" já está em uso` });
  }

  // Editar o status por aqui (em vez de via allocateAsset) não mexia no histórico de
  // alocação — o registro aberto continuava com as notas antigas (ex: "Recolhido —
  // OS-X"), e a tela de detalhe mostra justamente essas notas como badge de status
  // atual (asset.allocations.find(a => !a.endedAt)?.notes), então ficava desatualizado
  // mesmo com o status já corrigido. Fecha o registro aberto e abre um novo condizente
  // sempre que o status muda por aqui, igual o allocateAsset já faz.
  const statusChanged = data.status !== undefined && data.status !== existing.status;

  const asset = await prisma.$transaction(async (tx) => {
    if (statusChanged) {
      await tx.assetAllocation.updateMany({
        where: { assetId: id, endedAt: null },
        data:  { endedAt: new Date() },
      });
      await tx.assetAllocation.create({
        data: {
          assetId:     id,
          setor:       data.setor       !== undefined ? data.setor       : existing.setor,
          responsavel: data.responsavel !== undefined ? data.responsavel : existing.responsavel,
          notes:       `Status ajustado manualmente para ${data.status} por ${req.user.name}`,
          createdById: req.user.id,
        },
      });
    }
    return tx.asset.update({
      where: { id },
      data: { ...data, ...(newAttributes !== undefined ? { attributes: newAttributes } : {}) },
      include,
    });
  });
  res.json(fmt(asset));
}

// POST /api/assets/:id/inventory-item — "Disponibilizar no Estoque" para um ativo que já
// existe no Parqueamento (fora do fluxo de cadastro em lote, que já tinha essa opção —
// ver availableInStock em createAsset). Cria um InventoryItem novo com 1 unidade
// representando este ativo específico e vincula os dois, para que ele passe a aparecer
// nas buscas de item de estoque (ex: picker de itens de uma OS de Evento) pelo nome.
export async function createInventoryItemForAsset(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

  const asset = await prisma.asset.findUnique({ where: { id }, include: { subcategory: true } });
  if (!asset) return res.status(404).json({ error: "Ativo não encontrado" });
  if (asset.inventoryItemId) {
    return res.status(400).json({ error: "Este ativo já está vinculado a um item de estoque" });
  }

  const name = asset.hostname || asset.subcategory?.name || asset.tombo || `Ativo #${asset.id}`;

  const updated = await prisma.$transaction(async (tx) => {
    const item = await tx.inventoryItem.create({
      data: {
        name,
        unitMeasure: "un",
        quantity: 1,
        requestable: true,
        defaultAssetSubcategoryId: asset.subcategoryId,
        createdById: req.user.id,
      },
    });
    return tx.asset.update({ where: { id }, data: { inventoryItemId: item.id }, include });
  });

  res.json(fmt(updated));
}

export async function deleteAsset(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

  const existing = await prisma.asset.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Ativo não encontrado" });

  await prisma.asset.delete({ where: { id } });
  res.status(204).end();
}

export async function uploadAssetPhoto(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

  const existing = await prisma.asset.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Ativo não encontrado" });
  if (!req.file) return res.status(400).json({ error: "Nenhuma imagem enviada" });

  const filename = await saveCatalogPhoto(req.file.buffer, "item", id);
  const asset = await prisma.asset.update({ where: { id }, data: { photo: filename }, include });
  res.json(fmt(asset));
}

export async function deleteAssetPhoto(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

  const existing = await prisma.asset.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Ativo não encontrado" });

  await deleteCatalogPhoto("item", id);
  const asset = await prisma.asset.update({ where: { id }, data: { photo: null }, include });
  res.json(fmt(asset));
}

// POST /api/assets/backfill-from-tickets
// Cria retroativamente registros de Parqueamento para chamados concluídos que ainda não têm
// o ativo correspondente, e também repara registros já existentes que ficaram sem
// subcategoria (criados antes de o item de estoque ter um mapeamento configurado — ver
// InventoryItem.defaultAssetSubcategoryId).
export async function backfillAssetsFromTickets(req, res) {
  const tickets = await prisma.ticket.findMany({
    where: { status: "COMPLETED", extraData: { not: null } },
    select: {
      id: true,
      ticketNumber: true,
      department: true,
      requesterName: true,
      openedById: true,
      extraData: true,
    },
  });

  let created  = 0;
  let repaired = 0;
  let skipped  = 0;

  for (const ticket of tickets) {
    const requests = extractInventoryRequests(ticket.extraData);

    for (const r of requests) {
      const item = await prisma.inventoryItem.findUnique({ where: { id: r.itemId } });
      if (!item) { skipped++; continue; }

      // Um patrimônio por unidade pedida (mesma regra do fechamento do chamado). Antes o
      // fechamento criava um único registro por item, então chamados com quantidade > 1
      // ficaram com unidades faltando — aqui só a diferença é criada.
      const qty      = Number(r.quantity) || 0;
      const expected = Math.max(1, Math.floor(qty));
      const existing = await prisma.asset.findMany({
        where: { ticketId: ticket.id, inventoryItemId: r.itemId },
        select: { id: true, subcategoryId: true },
      });

      const toRepair = item.defaultAssetSubcategoryId ? existing.filter((a) => !a.subcategoryId) : [];
      if (toRepair.length > 0) {
        await prisma.asset.updateMany({
          where: { id: { in: toRepair.map((a) => a.id) } },
          data:  { subcategoryId: item.defaultAssetSubcategoryId },
        });
        repaired += toRepair.length;
      }

      const missing = expected - existing.length;
      if (missing <= 0) { if (toRepair.length === 0) skipped++; continue; }

      await prisma.asset.createMany({
        data: Array.from({ length: missing }, (_, n) => ({
          tombo:           null,
          hostname:        r.itemName || item.name,
          status:          "ATIVO",
          setor:           ticket.department,
          responsavel:     ticket.requesterName,
          notes:           `Entregue via chamado ${ticket.ticketNumber} (${existing.length + n + 1}/${expected}). Importado retroativamente.`,
          assignedUserId:  ticket.openedById,
          ticketId:        ticket.id,
          inventoryItemId: r.itemId,
          subcategoryId:   item.defaultAssetSubcategoryId,
          attributes:      {},
          createdById:     req.user.id,
        })),
      });
      created += missing;
    }
  }

  res.json({ created, repaired, skipped });
}

export async function allocateAsset(req, res) {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "ID inválido" });

  const parsed = allocSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Dados inválidos" });

  const existing = await prisma.asset.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "Ativo não encontrado" });

  const asset = await prisma.$transaction(async (tx) => {
    await tx.assetAllocation.updateMany({
      where: { assetId: id, endedAt: null },
      data:  { endedAt: new Date() },
    });
    await tx.assetAllocation.create({
      data: {
        assetId:     id,
        setor:       parsed.data.setor ?? null,
        responsavel: parsed.data.responsavel ?? null,
        notes:       parsed.data.notes ?? null,
        createdById: req.user.id,
      },
    });
    return tx.asset.update({
      where: { id },
      data: {
        setor:       parsed.data.setor ?? null,
        responsavel: parsed.data.responsavel ?? null,
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
      },
      include,
    });
  });

  res.json(fmt(asset));
}
