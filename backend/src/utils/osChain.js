// Cadeia de OS de um mesmo equipamento: Recolhimento → Manutenção → Entrega.
// Essas OS nascem uma da outra (botões "Iniciar Manutenção"/"Iniciar Entrega") e ficam
// ligadas pelo chamado de origem — não há uma chave direta entre elas. Os nomes são os
// mesmos que o resto do sistema usa para decidir o fluxo (ver WorkOrderDetailPage).

export const OS_CHAIN_TYPES = ["Recolhimento de Equipamento", "Manutenção", "Entrega"];

// Monta as etapas da cadeia de `os` a partir das OS irmãs (mesmo chamado) já carregadas.
//   os:       { id, tipo: { name }, tickets: [{ ticket: { id } }] }
//   siblings: [{ id, osNumber, status, tipo: { name }, tickets: [{ ticketId }] }]
// Devolve null quando a OS não é da cadeia ou quando só ela própria existe (uma Entrega de
// equipamento novo, sem recolhimento nem manutenção, não tem "cadeia" para mostrar).
export function buildChain(os, siblings) {
  if (!OS_CHAIN_TYPES.includes(os.tipo?.name)) return null;
  const ticketId = os.tickets?.[0]?.ticket?.id;
  if (!ticketId) return null;

  const mine = siblings.filter((s) => s.tickets.some((t) => t.ticketId === ticketId));
  const steps = OS_CHAIN_TYPES.map((name) => {
    // Se o chamado tiver mais de uma OS do mesmo tipo (ex.: duas manutenções), vale a mais recente
    const found = mine.filter((s) => s.tipo.name === name).sort((a, b) => b.id - a.id)[0];
    return found
      ? { tipo: name, id: found.id, osNumber: found.osNumber, status: found.status, current: found.id === os.id }
      : { tipo: name, id: null, osNumber: null, status: null, current: false };
  });

  return steps.filter((s) => s.id).length >= 2 ? steps : null;
}
