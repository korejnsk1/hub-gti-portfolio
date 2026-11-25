import { AlarmClock, AlertTriangle, CheckCircle2, PauseCircle, Timer } from "lucide-react";
import { serverNow } from "../../lib/serverTime";
import { TONE_PILL, slaBadge } from "./slaText";
import { useSlaView } from "./useSla";

const ICON = { ok: Timer, warn: AlarmClock, late: AlertTriangle, missed: AlertTriangle, met: CheckCircle2, paused: PauseCircle };

export function SlaPill({ badge, className = "" }) {
  if (!badge) return null;
  const Icon = ICON[badge.tone];
  return (
    <span title={badge.title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-medium leading-4 ${TONE_PILL[badge.tone]} ${className}`}>
      <Icon size={11} className="shrink-0" /> {badge.label}
    </span>
  );
}

// Selo do SLA do chamado (cartão, linha, cabeçalho). `quiet`: no quadro, o pausado já tem o próprio selo.
export default function SlaChip({ ticket, quiet = false }) {
  const view = useSlaView(ticket);
  const badge = slaBadge(view, serverNow());
  if (!badge || (quiet && badge.tone === "paused")) return null;
  return <SlaPill badge={badge} />;
}
