import { prisma } from "../config/prisma.js";
import ascom from "./ascom.js";
import { sectorSettings } from "../utils/sectorSettings.js";

// Modelos de módulo que já vêm com o sistema. São só a SEMENTE: na primeira subida criam o módulo
// (fluxo, formulário, textos e catálogo) e, daí em diante, a configuração é do próprio módulo,
// editada pela tela — o deploy não sobrescreve mais nada. O arquivo continua servindo de "padrão"
// para o botão "Restaurar fluxo padrão".
const DEFINITIONS = [ascom];

// As fotos de exemplo do catálogo da ASCOM não acompanham esta versão: os itens nascem sem foto.
const photoUrl = () => null;

export const getDefinition = (code) => DEFINITIONS.find((d) => d.code === code) ?? null;

export async function syncSectors() {
  for (const def of DEFINITIONS) {
    const exists = await prisma.sector.findUnique({ where: { code: def.code }, select: { code: true } });
    if (!exists) {
      await prisma.sector.create({
        data: {
          code: def.code, name: def.name, prefix: def.prefix, description: def.description ?? null,
          sortOrder: def.sortOrder ?? 0, statuses: def.statuses, formFields: def.formFields,
          settings: def.settings ?? undefined,
        },
      });
    }

    const existing = await prisma.sectorRequestType.count({ where: { sectorCode: def.code } });
    if (existing === 0 && def.types?.length) {
      const category = await prisma.sectorCategory.create({ data: { sectorCode: def.code, name: def.category ?? def.name } });
      await prisma.sectorRequestType.createMany({
        data: def.types.map((t, i) => ({
          sectorCode: def.code, categoryId: category.id, name: t.name, specs: t.specs ?? null,
          photo: photoUrl(t.photo), gallery: undefined,
          requiresQuantity: !!t.requiresQuantity, sortOrder: i,
        })),
      });
    }
  }
  await syncLotadosAsMembers();
  await upgradeSectors();
}

// ── Atualização de módulos antigos (roda a cada boot, mas só age uma vez por módulo) ──────────────

async function upgradeSectors() {
  const sectors = await prisma.sector.findMany();
  for (const sector of sectors) {
    await ensureCategories(sector);
    if ((sector.settings?.formVersion ?? 1) < 2) await upgradeFormV2(sector);
  }
}

// Itens do catálogo de antes das categorias entram numa categoria (a primeira do módulo, ou uma nova
// com o nome do catálogo); as solicitações deles herdam a categoria.
async function ensureCategories(sector) {
  const orphans = await prisma.sectorRequestType.findMany({ where: { sectorCode: sector.code, categoryId: null }, select: { id: true } });
  if (orphans.length === 0) {
    // Módulo criado pela tela antes das categorias: ganha uma para o catálogo poder começar
    if (await prisma.sectorCategory.count({ where: { sectorCode: sector.code } }) === 0) {
      await prisma.sectorCategory.create({ data: { sectorCode: sector.code, name: "Geral" } });
    }
    return;
  }
  const category = await prisma.sectorCategory.findFirst({ where: { sectorCode: sector.code }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] })
    ?? await prisma.sectorCategory.create({ data: { sectorCode: sector.code, name: sectorSettings(sector.settings).catalogLabel } });
  const ids = orphans.map((t) => t.id);
  await prisma.sectorRequestType.updateMany({ where: { id: { in: ids } }, data: { categoryId: category.id } });
  await prisma.sectorRequest.updateMany({ where: { typeId: { in: ids }, categoryId: null }, data: { categoryId: category.id, categoryName: category.name } });
}

// Formulário v1 → v2: "mostrar para o item X" (showWhen.typeName) e "só itens que pedem quantidade"
// (onlyIfType) viram "mostrar para estas subcategorias" (showWhen.typeIds). Campo cuja condição não
// encontra mais nenhum item fica arquivado. Os destaques do painel vêm do modelo, se houver.
async function upgradeFormV2(sector) {
  const types = await prisma.sectorRequestType.findMany({ where: { sectorCode: sector.code }, select: { id: true, name: true, requiresQuantity: true } });
  const seed = new Map((getDefinition(sector.code)?.formFields ?? []).map((f) => [f.key, f]));
  const fields = (sector.formFields ?? []).map(({ showWhen, onlyIfType, ...field }) => {
    const out = { ...field };
    if (seed.get(field.key)?.highlight) out.highlight = true;
    if (showWhen?.typeName || onlyIfType) {
      const ids = types.filter((t) => (!showWhen?.typeName || t.name === showWhen.typeName) && (!onlyIfType || t[onlyIfType])).map((t) => t.id);
      if (ids.length) out.showWhen = { typeIds: ids };
      else out.archived = true;
    } else if (showWhen) {
      out.showWhen = showWhen;
    }
    return out;
  });
  await prisma.sector.update({
    where: { code: sector.code },
    data: { formFields: fields, settings: { ...(sector.settings ?? {}), formVersion: 2 } },
  });
}

// Técnico lotado num módulo (User.sector) é sempre da equipe dele: garante o vínculo em SectorMember
// também para quem foi lotado direto no banco ou antes de existir a tabela de membros.
async function syncLotadosAsMembers() {
  const sectors = await prisma.sector.findMany({ select: { code: true } });
  for (const { code } of sectors) {
    const lotados = await prisma.user.findMany({
      where: { role: "TECHNICIAN", sector: code, sectorMemberships: { none: { sectorCode: code } } },
      select: { id: true },
    });
    if (lotados.length) {
      await prisma.sectorMember.createMany({ data: lotados.map((u) => ({ sectorCode: code, userId: u.id })), skipDuplicates: true });
    }
  }
}
