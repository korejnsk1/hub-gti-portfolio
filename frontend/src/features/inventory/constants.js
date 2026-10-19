export const UNIT_OPTIONS = ["un", "cx", "par", "rolo", "m", "kg", "L", "pç"];

export const NUCLEO_LABEL = { NMT: "NMT", NIR: "NIR", NSS: "NSS", NONE: "Sem núcleo" };

export const NUCLEO_OPTIONS = [
  { value: "NMT", label: "NMT – Manutenção Técnica" },
  { value: "NIR", label: "NIR – Infraestrutura e Redes" },
  { value: "NSS", label: "NSS – Suporte e Sistemas" },
];

export const STATUS_OPTIONS = [
  { key: "ATIVO", label: "Ativos" },
  { key: "INATIVO", label: "Inativos" },
  { key: "", label: "Todos" },
];

export const TRACKING_MODE_STYLE = {
  QUANTITY: { label: "Quantidade", cls: "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300" },
  UNITS: { label: "Tombos", cls: "bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300" },
};

// Itens controlados por quantidade usam `quantity`; os controlados por tombo, as unidades disponíveis
export const availableOf = (item) => (item.trackingMode !== "UNITS" ? (item.quantity ?? 0) : (item.disponivel ?? 0));

// Alerta de estoque: zerado, ou o que sobra é pouco perto do que está em uso
export function stockLevel(item) {
  const available = availableOf(item);
  if (available === 0) return "empty";
  const inUse = item.emUso ?? 0;
  if (inUse > 0 && available / (available + inUse) <= 0.2) return "low";
  return "ok";
}
