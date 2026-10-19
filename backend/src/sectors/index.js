import { prisma } from "../config/prisma.js";
import ascom from "./ascom.js";

// Registro dos módulos de setor. Para criar um novo setor: adicione o arquivo de definição
// (ver ascom.js) e liste-o aqui — o restante (rotas, telas, permissões, relatórios) é genérico.
const DEFINITIONS = [ascom];

const photoUrl = (name) => (name ? `/ascom/materiais/${name}.jpg` : null);

export const getDefinition = (code) => DEFINITIONS.find((d) => d.code === code) ?? null;

// Cria o módulo e o catálogo inicial na primeira subida. Depois disso a configuração é do setor:
// a equipe edita o catálogo e o FLUXO DE STATUS pela tela, e nenhum dos dois é sobrescrito pelo
// deploy (o fluxo só segue o código enquanto `flowCustomized` for falso). O formulário de abertura,
// o nome e os textos seguem a definição do código, atualizada a cada deploy.
export async function syncSectors() {
  for (const def of DEFINITIONS) {
    const base = {
      name: def.name, prefix: def.prefix, description: def.description ?? null,
      sortOrder: def.sortOrder ?? 0, formFields: def.formFields, settings: def.settings ?? undefined,
    };
    const current = await prisma.sector.findUnique({ where: { code: def.code }, select: { flowCustomized: true } });
    await prisma.sector.upsert({
      where: { code: def.code },
      create: { code: def.code, ...base, statuses: def.statuses },
      update: current?.flowCustomized ? base : { ...base, statuses: def.statuses },
    });

    const existing = await prisma.sectorRequestType.count({ where: { sectorCode: def.code } });
    if (existing === 0 && def.types?.length) {
      await prisma.sectorRequestType.createMany({
        data: def.types.map((t, i) => ({
          sectorCode: def.code, name: t.name, specs: t.specs ?? null,
          photo: photoUrl(t.photo), gallery: t.gallery?.length ? t.gallery.map(photoUrl) : undefined,
          requiresQuantity: !!t.requiresQuantity, sortOrder: i,
        })),
      });
    }
  }
}
