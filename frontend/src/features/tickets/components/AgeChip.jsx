import Tag from "../../../components/kit/Tag";
import { serverNow } from "../../../lib/serverTime";
import { ticketAge } from "../age";

// Etiqueta neutra de idade/duração do chamado (regras em ../age.js)

export default function AgeChip({ ticket }) {
  const age = ticketAge(ticket, serverNow());
  return age ? <Tag title={age.title}>{age.label}</Tag> : null;
}
