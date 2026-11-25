import { useState } from "react";
import { Activity, Boxes, Building2, ClipboardList, Monitor, Star, Ticket, Timer, Users } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import DepartmentComparePanel from "../../components/DepartmentComparePanel";
import Tabs from "../../components/kit/Tabs";
import AssetsPanel from "./AssetsPanel";
import FeedbackPanel from "./FeedbackPanel";
import InventoryPanel from "./InventoryPanel";
import OsPanel from "./OsPanel";
import PeriodBar from "./PeriodBar";
import SlaPanel from "./SlaPanel";
import SystemPanel from "./SystemPanel";
import TeamPanel from "./TeamPanel";
import TicketsPanel from "./TicketsPanel";
import { exportCombinedPdf, exportOsPdf, exportSlaPdf, exportTicketsPdf } from "./pdf";
import { fmtMonthLong, localDateStr } from "./dates";
import useFeedbackReport from "./useFeedbackReport";
import useReport from "./useReport";

// Relatórios: chamados, SLA, ordens de serviço, estoque e equipe por período; Parqueamento (estado atual);
// avaliações, comparação por setor e uso do sistema (só administradores). A exportação em PDF vale
// para as abas de Chamados, SLA e OS; as demais visões exportam planilha onde há tabela.

const TAB_LABEL = { chamados: "Chamados", sla: "SLA", os: "Ordens de Serviço" };

export default function AnalyticsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const today = localDateStr();

  const [panel, setPanel] = useState("chamados");
  const [range, setRange] = useState({ from: localDateStr(Date.now() - 30 * 86400000), to: today });
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfErr, setPdfErr] = useState("");

  const report = useReport({ panel, range });
  const feedback = useFeedbackReport({ enabled: isAdmin && panel === "avaliacoes" });

  const tabs = [
    { key: "chamados", label: "Chamados", icon: Ticket },
    { key: "sla", label: "SLA", icon: Timer },
    { key: "os", label: "Ordens de Serviço", icon: ClipboardList },
    { key: "ativos", label: "Parqueamento", icon: Monitor },
    { key: "estoque", label: "Estoque", icon: Boxes },
    { key: "equipe", label: "Equipe", icon: Users },
    ...(isAdmin ? [
      { key: "avaliacoes", label: "Avaliações", icon: Star },
      { key: "setor", label: "Por setor", icon: Building2 },
      { key: "sistema", label: "Sistema", icon: Activity },
    ] : []),
  ];
  // Abas com período próprio das telas; Parqueamento, Avaliações e Por setor têm filtros próprios
  const hasPeriod = ["chamados", "sla", "os", "estoque", "equipe", "sistema"].includes(panel);
  const exportable = ["chamados", "sla", "os"].includes(panel);

  async function run(fn) {
    setPdfBusy(true); setPdfErr("");
    try { await fn(); } catch { setPdfErr("Não foi possível gerar o PDF."); } finally { setPdfBusy(false); }
  }

  const exportTab = () => run(async () => {
    if (panel === "chamados") return exportTicketsPdf(report.data, report.monthly, range);
    if (panel === "sla") return exportSlaPdf(range);
    const os = await report.ensureOs();
    return exportOsPdf(os.data, os.monthly, range);
  });

  const exportAll = () => run(async () => {
    const os = await report.ensureOs();
    const fb = isAdmin ? await feedback.ensureData() : null;
    const label = feedback.customRange ? `${feedback.from} a ${feedback.to}` : fmtMonthLong(feedback.month);
    return exportCombinedPdf(report.data, report.monthly, os.data, os.monthly, range, fb, label);
  });

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-5 p-4 md:p-6">
        <Tabs items={tabs} value={panel} onChange={setPanel} />

        {hasPeriod && (
          <PeriodBar
            range={range}
            onChange={setRange}
            busy={pdfBusy}
            disabled={report.loading}
            error={pdfErr}
            tabLabel={TAB_LABEL[panel]}
            exportable={exportable}
            onExportTab={exportTab}
            onExportAll={exportAll}
          />
        )}

        <div key={panel} className="motion-rise">
          {panel === "chamados" && <TicketsPanel report={report} range={range} />}
          {panel === "sla" && <SlaPanel range={range} />}
          {panel === "os" && <OsPanel report={report} range={range} />}
          {panel === "ativos" && <AssetsPanel report={report} />}
          {panel === "estoque" && <InventoryPanel range={range} />}
          {panel === "equipe" && <TeamPanel range={range} />}
          {panel === "sistema" && isAdmin && <SystemPanel range={range} />}
          {panel === "avaliacoes" && isAdmin && <FeedbackPanel f={feedback} />}
          {panel === "setor" && isAdmin && <DepartmentComparePanel />}
        </div>
      </main>
    </div>
  );
}
