import { DatabaseBackup, Server } from "lucide-react";
import HostsTabs from "./HostsTabs";

// Abas novas do Monitoramento ainda sem dados (fases 2 e 3): mostram o que vai entrar aqui
const CONTENT = {
  servidor: {
    icon: Server,
    title: "Hardware do servidor",
    text: "CPU, memória, discos, rede e contêineres do servidor 10.0.4.98, onde rodam o Coolify, o HUB GTi e os outros sistemas.",
  },
  backups: {
    icon: DatabaseBackup,
    title: "Backups dos bancos",
    text: "Último backup de cada banco, falhas e atrasos, com o histórico dos últimos 30 dias, lidos das tarefas agendadas do Coolify.",
  },
};

export default function MonitoringSoon({ tab }) {
  const { icon: Icon, title, text } = CONTENT[tab];
  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="mx-auto max-w-[1500px] space-y-4 p-4 md:p-6">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Monitoramento</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Rede, servidor e backups da ORGAO.</p>
        </div>
        <HostsTabs />
        <div className="card flex flex-col items-center gap-2 px-6 py-12 text-center">
          <Icon size={28} className="text-slate-300 dark:text-gray-600" />
          <p className="font-medium text-slate-800 dark:text-gray-100">{title}</p>
          <p className="max-w-md text-sm text-slate-500 dark:text-gray-400">{text}</p>
          <span className="mt-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:ring-amber-800">Em configuração</span>
        </div>
      </main>
    </div>
  );
}
