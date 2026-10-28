// O que está travando uma OS em aberto — hoje só visível dentro da própria OS. Serve ao
// cartão (uma linha discreta) e à aba Pendências. OS fechadas não têm bloqueios.

// `rules` = useOsRules() (Configurações › Sistema)
export function osBlockers(os, rules = {}) {
  if (os.status === "CONCLUIDA" || os.status === "CANCELADA") return [];
  const list = [];
  if (os.authorizationStatus === "PENDING") list.push({ key: "auth", label: "Aguardando autorização" });
  if (os.authorizationStatus === "REJECTED") list.push({ key: "auth-rejected", label: "Autorização recusada" });
  if (os.deliveryTermStatus === "PENDING") list.push({ key: "term", label: "Aguardando aceite do termo" });
  // Só a partir de "Em andamento": OS aberta sem equipe é o normal, mas sem ninguém ela não pode ser concluída
  if (rules.requireTeam && os.status === "EM_ANDAMENTO" && !os.tecnicos?.length) list.push({ key: "team", label: "Sem técnico na equipe" });
  const items = os.pendingItemReturns ?? 0;
  if (items > 0) list.push({ key: "items", label: `${items} ite${items === 1 ? "m" : "ns"} a devolver` });
  return list;
}
