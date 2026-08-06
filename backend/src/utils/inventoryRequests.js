// Um campo "item de inventário" do formulário de chamado guarda uma lista de itens
// (vários equipamentos podem ser pedidos no mesmo chamado). Chamados abertos antes disso
// gravaram um único objeto no lugar da lista — achatar os dois formatos aqui evita que
// cada consumidor precise saber dessa diferença.
export function extractInventoryRequests(extraData) {
  return Object.values(extraData || {})
    .flatMap((v) => (Array.isArray(v) ? v : [v]))
    .filter((v) => v && typeof v === "object" && v.__type === "inventory_item" && v.itemId);
}
