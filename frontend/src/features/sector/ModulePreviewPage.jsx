import { Link, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { SectorBadge } from "./IdentityPickers";
import ModulePreview from "./ModulePreview";
import { SectorLoading, canManageSector, sectorPath, useSectorConfig } from "./sectorUtils";

// /setor/:code/previa — a tela de pedido do módulo vista por quem pede, para a equipe e o gestor
// conferirem antes de publicar (e depois de cada mudança no catálogo ou no formulário).

export default function ModulePreviewPage() {
  const { code } = useParams();
  const { user } = useAuth();
  const { config, error } = useSectorConfig(code);
  if (!config) return <SectorLoading error={error} />;
  const back = canManageSector(user, code) ? sectorPath(code, "/configuracoes") : sectorPath(code);

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <SectorBadge icon={config.settings.icon} color={config.settings.color} />
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Pré-visualização · {config.name}</h1>
              <p className="text-xs text-slate-500 dark:text-gray-400">Só os itens ativos aparecem, como para quem pede.</p>
            </div>
          </div>
          <Link to={back} className="btn-secondary px-3.5 py-2 text-sm"><ArrowLeft size={14} /> Voltar</Link>
        </div>
        <ModulePreview config={config} code={config.code} />
      </main>
    </div>
  );
}
