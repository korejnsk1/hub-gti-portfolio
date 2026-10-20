import { prisma } from "../config/prisma.js";
import { validateFlow } from "./sectorFlow.js";
import { sectorSettings } from "./sectorSettings.js";

// Montagem de um módulo novo: o ponto de partida (modelo pronto ou cópia de outro módulo) e a lista de
// pendências que decide quando um rascunho pode ser publicado.

// Chaves de settings que um módulo herda do ponto de partida. Ícone e cor são da identidade escolhida;
// formVersion é interna (controla conversões no boot).
const INHERITED_SETTINGS = ["catalogLabel", "itemLabel", "catalogTitle", "notice", "contact", "features", "panelView", "flagPresets"];

export function inheritedSettings(raw) {
  const s = sectorSettings(raw);
  return Object.fromEntries(INHERITED_SETTINGS.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));
}

// Conteúdo de partida: o de um modelo (já no formato de criação) ou o de um módulo existente.
// Itens copiados não levam fotos (os arquivos são do outro módulo) nem responsável padrão (a equipe é
// outra). Campos arquivados ficam para trás: só existem por causa de respostas antigas do original.
export async function contentFromSector(code) {
  const sector = await prisma.sector.findUnique({ where: { code } });
  if (!sector) return null;
  const [categories, tags] = await Promise.all([
    prisma.sectorCategory.findMany({
      where: { sectorCode: code, active: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      include: { types: { where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] } },
    }),
    prisma.sectorTag.findMany({ where: { sectorCode: code, active: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
  ]);
  return {
    sourceName: sector.name,
    settings: inheritedSettings(sector.settings),
    statuses: sector.statuses,
    formFields: (sector.formFields ?? []).filter((f) => !f.archived),
    categories: categories.map((c) => ({
      name: c.name, description: c.description,
      types: c.types.map((t) => ({
        sourceId: t.id, name: t.name, specs: t.specs, instructions: t.instructions,
        fields: (t.fields ?? []).filter((f) => !f.archived), slaHours: t.slaHours, priority: t.priority,
        requiresApproval: t.requiresApproval, dualApproval: t.dualApproval, requiresQuantity: t.requiresQuantity,
      })),
    })),
    tags: tags.map((t) => ({ label: t.label, color: t.color })),
  };
}

// Grava catálogo e tags do ponto de partida no módulo `code` (dentro da transação `tx`) e devolve o
// formulário geral com as condições "mostrar para estas subcategorias" apontando para os itens novos.
export async function applyContent(tx, code, content) {
  const idMap = new Map();
  let typeOrder = 0;
  for (const [ci, c] of content.categories.entries()) {
    const category = await tx.sectorCategory.create({
      data: { sectorCode: code, name: c.name, description: c.description ?? null, sortOrder: ci },
    });
    for (const t of c.types ?? []) {
      const created = await tx.sectorRequestType.create({
        data: {
          sectorCode: code, categoryId: category.id, name: t.name, specs: t.specs ?? null,
          instructions: t.instructions ?? null, fields: t.fields?.length ? t.fields : undefined,
          slaHours: t.slaHours ?? null, priority: t.priority ?? "MEDIUM",
          requiresApproval: !!t.requiresApproval, dualApproval: !!(t.requiresApproval && t.dualApproval),
          requiresQuantity: !!t.requiresQuantity, sortOrder: typeOrder++,
        },
      });
      if (t.sourceId) idMap.set(t.sourceId, created.id);
    }
  }
  if (content.tags?.length) {
    await tx.sectorTag.createMany({ data: content.tags.map((t, i) => ({ sectorCode: code, label: t.label, color: t.color, sortOrder: i })) });
  }
  return (content.formFields ?? []).flatMap((f) => {
    const ids = f.showWhen?.typeIds;
    if (!ids?.length) return [f];
    const mapped = ids.map((id) => idMap.get(id)).filter(Boolean);
    // Condição que apontava só para itens que não vieram (desativados no original): o campo não teria
    // a quem aparecer, então fica de fora
    if (mapped.length === 0) return [];
    return [{ ...f, showWhen: { ...f.showWhen, typeIds: mapped } }];
  });
}

// ── Pendências para publicar ─────────────────────────────────────────────────────
// `required` bloqueia a publicação; os demais são recomendações. `tab` é a aba da tela de
// configuração que resolve o item.
export async function readinessOf(sector) {
  const code = sector.code;
  const [types, members, typesWithFields] = await Promise.all([
    prisma.sectorRequestType.count({ where: { sectorCode: code, active: true, category: { active: true } } }),
    prisma.sectorMember.count({ where: { sectorCode: code, user: { active: true } } }),
    prisma.sectorRequestType.findMany({ where: { sectorCode: code, active: true }, select: { fields: true } }),
  ]);
  const s = sectorSettings(sector.settings);
  const generalFields = (sector.formFields ?? []).filter((f) => !f.archived).length;
  const typeFields = typesWithFields.reduce((n, t) => n + (t.fields ?? []).filter((f) => !f.archived).length, 0);
  const flowErrors = validateFlow(sector.statuses).errors;

  const items = [
    {
      key: "catalog", required: true, tab: "catalogo", done: types > 0,
      label: `${s.catalogLabel}: ao menos um ${s.itemLabel} ativo`,
      detail: types > 0 ? `${types} ativo${types === 1 ? "" : "s"}` : `Quem pede escolhe um ${s.itemLabel} antes de preencher o pedido.`,
    },
    {
      key: "team", required: true, tab: "equipe", done: members > 0,
      label: "Equipe: ao menos uma pessoa para atender",
      detail: members > 0 ? `${members} na equipe` : "Sem equipe, ninguém recebe nem atende os pedidos.",
    },
    {
      key: "flow", required: true, tab: "fluxo", done: flowErrors.length === 0,
      label: "Fluxo de status válido",
      detail: flowErrors[0] ?? `${sector.statuses.length} status`,
    },
    {
      key: "form", required: false, tab: "formulario", done: generalFields + typeFields > 0,
      label: "Formulário com ao menos um campo",
      detail: generalFields + typeFields > 0 ? `${generalFields + typeFields} campo${generalFields + typeFields === 1 ? "" : "s"}` : "Sem campos, o pedido chega só com o item escolhido.",
    },
    {
      key: "manager", required: false, tab: "geral", done: !!sector.departmentId,
      label: "Departamento gestor definido",
      detail: sector.departmentId ? "O chefe do departamento gerencia o módulo." : "Sem departamento, a própria equipe configura o módulo.",
    },
    {
      key: "description", required: false, tab: "geral", done: !!sector.description?.trim(),
      label: "Descrição para quem vai pedir",
      detail: "Aparece ao lado do nome do módulo na tela de abrir chamado.",
    },
    {
      key: "contact", required: false, tab: "textos", done: !!(s.notice?.trim() || s.contact?.phone?.trim()),
      label: "Aviso ou contato na abertura",
      detail: "Orientações e um telefone para dúvidas no topo do formulário.",
    },
  ];
  return {
    items,
    ready: items.every((i) => !i.required || i.done),
    done: items.filter((i) => i.done).length,
    total: items.length,
  };
}
