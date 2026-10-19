import bcrypt from "bcrypt";
import { prisma } from "../src/config/prisma.js";

// Credenciais fixas para os 4 papéis — CPFs válidos pelo algoritmo brasileiro
export const USERS = {
  admin: { cpf: "52998224725", password: "Admin@test123", name: "Admin Teste",   role: "ADMIN" },
  tech:  { cpf: "71428793860", password: "Tech@test123",  name: "Tech Teste",    role: "TECHNICIAN" },
  user:  { cpf: "87748248800", password: "User@test123",  name: "User Teste",    role: "USER" },
  chefe: { cpf: "11144477735", password: "Chefe@test123", name: "Chefe Teste",   role: "CHEFE_SETOR" },
  // Técnicos de módulos de setor: a "tag" do setor está em `sector`, o role no banco segue TECHNICIAN
  ascom: { cpf: "39053344705", password: "Ascom@test123", name: "Ascom Teste",   role: "TECHNICIAN", sector: "ASCOM" },
  ascom2: { cpf: "12345678909", password: "Ascom2@test123", name: "Ascom Dois",  role: "TECHNICIAN", sector: "ASCOM" },
  other: { cpf: "98765432100", password: "Other@test123", name: "Outro Usuario", role: "USER" },
};

export let dept;
export let unit;
export let category;
export let subcategory;         // requiresApproval: false
export let subcategoryApproval; // requiresApproval: true

async function wipeAll() {
  // Esvazia todas as tabelas (menos o histórico de migrations) com FK desativada — assim modelos
  // novos entram sozinhos na limpeza, sem manter uma lista aqui.
  const tables = await prisma.$queryRaw`
    SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = DATABASE() AND table_name <> '_prisma_migrations'`;
  await prisma.$executeRaw`SET FOREIGN_KEY_CHECKS = 0`;
  for (const { name } of tables) await prisma.$executeRawUnsafe(`TRUNCATE TABLE \`${name}\``);
  await prisma.$executeRaw`SET FOREIGN_KEY_CHECKS = 1`;
}

beforeAll(async () => {
  await wipeAll();

  dept = await prisma.department.create({ data: { name: "TI Teste", active: true } });
  unit = await prisma.unit.create({ data: { name: "GTI Teste" } });

  for (const u of Object.values(USERS)) {
    const hash = await bcrypt.hash(u.password, 10);
    const created = await prisma.user.create({
      data: {
        name:         u.name,
        cpf:          u.cpf,
        role:         u.role,
        sector:       u.sector ?? "GTI",
        passwordHash: hash,
        active:       true,
        departmentId: dept.id,
        isChefe:      u.role === "CHEFE_SETOR",
      },
    });
    u.id = created.id;
  }

  category = await prisma.category.create({
    data: { name: "Hardware", code: "HARDWARE", sortOrder: 0 },
  });

  subcategory = await prisma.subcategory.create({
    data: { name: "Manutenção Geral", categoryId: category.id, requiresApproval: false, sortOrder: 0 },
  });

  subcategoryApproval = await prisma.subcategory.create({
    data: { name: "Troca de Equipamento", categoryId: category.id, requiresApproval: true, sortOrder: 1 },
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});
