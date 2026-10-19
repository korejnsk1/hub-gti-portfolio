// Módulos de setor. "GTI" é o sistema original; qualquer outro código é um módulo próprio (ASCOM...).
export const GTI_SECTOR = "GTI";

// Papel que o técnico de um módulo de setor assume em TODO o sistema (token, /auth/me, req.user).
// No banco ele continua sendo TECHNICIAN ("tag" do setor, sem poderes de admin), mas como nenhuma
// rota ou tela da GTI conhece esse papel, ele fica fora delas sem precisar de um filtro por rota.
export const SECTOR_STAFF_ROLE = "SECTOR_STAFF";

export function effectiveRole({ role, sector }) {
  return role === "TECHNICIAN" && sector && sector !== GTI_SECTOR ? SECTOR_STAFF_ROLE : role;
}

// Equipe da GTI para consultas ao banco: admins + técnicos que não são de outro módulo.
// Use onde antes se filtrava `role: { in: ["TECHNICIAN", "ADMIN"] }`.
export const GTI_STAFF_WHERE = {
  OR: [{ role: "ADMIN" }, { role: "TECHNICIAN", sector: GTI_SECTOR }],
};

export const GTI_TECHNICIAN_WHERE = { role: "TECHNICIAN", sector: GTI_SECTOR };
