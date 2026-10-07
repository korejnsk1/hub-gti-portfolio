import DistributionBar from "../../../components/kit/DistributionBar";
import { TICKET_BOARD_COLUMNS } from "../constants";

// Barra de distribuição dos chamados por status (uma fatia por coluna do quadro)

export default function StatusDistribution({ columns }) {
  const items = TICKET_BOARD_COLUMNS.map((c) => ({ key: c.key, label: c.label, dot: c.dot, count: columns[c.key].length }));
  return <DistributionBar items={items} noun="chamado" emptyText="Nenhum chamado neste núcleo" />;
}
