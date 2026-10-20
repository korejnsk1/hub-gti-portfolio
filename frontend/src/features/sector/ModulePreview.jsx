import { useState } from "react";
import { Eye, Headset } from "lucide-react";
import SectorRail from "../newTicket/SectorRail";
import Stepper from "../newTicket/Stepper";
import NewRequestFlow from "./NewRequestPage";
import { sectorIcon } from "./sectorIcons";

// A tela "Abrir chamado" como quem pede vai vê-la neste módulo: o trilho de setores, as etapas e o
// formulário de pedido de verdade (os mesmos componentes), em modo prévia — dá para escolher o item,
// preencher, ver as condições dos campos e as mensagens de erro, mas nada é enviado.

const capital = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export default function ModulePreview({ config, code, resetKey }) {
  const [step, setStep] = useState(1);
  const options = [
    { key: "gti", label: "GTI", short: "Suporte de TI", hint: "Na prévia, só o módulo pode ser escolhido", icon: Headset },
    { key: "modulo", label: config.name, short: config.description?.split(" — ")[0] ?? "", hint: config.description ?? "", icon: sectorIcon(config.settings?.icon) },
  ];
  return (
    <section aria-label="Pré-visualização da tela de pedido" className="overflow-hidden rounded-2xl border border-dashed border-slate-300 bg-canvas dark:border-gray-700 dark:bg-gray-950">
      <div className="flex items-center gap-2 border-b border-dashed border-slate-300 bg-white/70 px-4 py-2 text-xs text-slate-500 dark:border-gray-700 dark:bg-gray-900/60 dark:text-gray-400">
        <Eye size={13} className="shrink-0" />
        <span>Pré-visualização de <strong className="font-medium text-slate-700 dark:text-gray-200">Abrir chamado</strong> para quem pede. Nada é enviado.</span>
      </div>
      <div className="p-4 md:p-6">
        <Stepper step={1 + step} steps={["Setor", capital(config.settings?.itemLabel) || "Item", "Detalhes"]} />
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[14rem_340px_minmax(0,1fr)]">
          <SectorRail options={options} value="modulo" onChange={() => {}} />
          <NewRequestFlow key={resetKey} code={code} config={config} preview onStep={setStep} />
        </div>
      </div>
    </section>
  );
}
