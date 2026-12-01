import { fold, isValidCpf, makeCpf, seeded } from "./util.js";

// Quem aparece logado nos computadores. Com MOCK_HUB_DB_URL, usa pessoas reais do banco local do HUB (o
// login do Windows no domínio é o CPF, e é por ele que a ficha casa com o cadastro); sem banco, inventa.

const SYNTHETIC = [
  "Ana Paula Souza", "Bruno Henrique Lima", "Carla Mendes", "Daniel Araújo", "Elaine Costa", "Fábio Nogueira",
  "Gabriela Rocha", "Heitor Batista", "Isabela Prado", "João Vitor Melo", "Karina Duarte", "Lucas Ferreira",
  "Mariana Alves", "Nelson Barbosa", "Otávio Ramos", "Patrícia Gomes", "Rafael Pinheiro", "Sabrina Teixeira",
  "Tiago Cardoso", "Vanessa Luz", "Wagner Dias", "Yasmin Freitas", "Renata Moura", "Sérgio Castro",
];

function synthetic() {
  const rand = seeded(2026);
  return SYNTHETIC.map((name) => ({ name, cpf: makeCpf(rand), department: null, source: "gerado" }));
}

async function fromHubDb(url) {
  const mysql = await import("mysql2/promise");
  const conn = await mysql.createConnection({ uri: url, connectTimeout: 5000 });
  try {
    const [rows] = await conn.query(
      "SELECT u.name, u.cpf, d.name AS department FROM `User` u LEFT JOIN `Department` d ON d.id = u.departmentId " +
      "WHERE u.active = 1 AND u.cpf IS NOT NULL ORDER BY u.id LIMIT 300",
    );
    return rows
      .map((r) => ({ name: r.name, cpf: String(r.cpf).replace(/\D/g, ""), department: r.department, source: "hub" }))
      .filter((p) => isValidCpf(p.cpf));
  } finally {
    await conn.end();
  }
}

export async function loadPeople() {
  const url = process.env.MOCK_HUB_DB_URL;
  if (url) {
    try {
      const people = await fromHubDb(url);
      if (people.length) return { people, source: "hub" };
      console.warn("[mock] banco do HUB sem usuários ativos com CPF válido; usando pessoas geradas");
    } catch (err) {
      console.warn(`[mock] não deu para ler o banco do HUB (${err.code ?? err.message}); usando pessoas geradas`);
    }
  }
  return { people: synthetic(), source: "gerado" };
}

// Prefere alguém do mesmo setor do computador; sem ninguém do setor, vai tirando do resto em ordem
export function assignPeople(hosts, people, rand) {
  const free = [...people];
  const take = (pred) => {
    const i = free.findIndex(pred);
    if (i < 0) return null;
    return free.splice(i, 1)[0];
  };
  const out = new Map();
  for (const h of hosts) {
    if (!h.loggedIn) continue;
    const sameSector = take((p) => p.department && fold(p.department) === fold(h.sector));
    const person = sameSector ?? take(() => true) ?? people[Math.floor(rand() * people.length)];
    if (person) out.set(h.host, person);
  }
  return out;
}
