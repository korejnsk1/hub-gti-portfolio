import { Link } from "react-router-dom";
import { Network, Settings } from "lucide-react";
import { useHostsModule } from "./hostsModule";

// Com o módulo desligado, quem abrir /painel/monitoramento (link salvo, favorito) vê onde ligá-lo
export default function HostsRoute({ children }) {
  const { loaded, enabled } = useHostsModule();
  if (!loaded) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-600 border-t-transparent" />
      </div>
    );
  }
  if (enabled) return children;
  return (
    <main className="mx-auto max-w-lg p-4 pt-16 md:p-6 md:pt-24">
      <div className="card space-y-4 p-6 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400">
          <Network size={24} />
        </span>
        <div className="space-y-1">
          <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Módulo Monitoramento desligado</h1>
          <p className="text-sm text-slate-500 dark:text-gray-400">Ligue o módulo em Configurações › Sistema › Zabbix / AD para ver o mapa da rede, o servidor e os backups.</p>
        </div>
        <Link to="/painel/sistema?tab=zabbix" className="btn-primary inline-flex px-4 py-2 text-sm">
          <Settings size={15} /> Abrir configuração
        </Link>
      </div>
    </main>
  );
}
