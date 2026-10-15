import { CheckCircle2, Clock, Eye, Info, Navigation, PlusCircle, Search, Ticket, AlertTriangle, Wrench } from "lucide-react";

export const DEFAULT_EMERGENCY = "Em caso de falha crítica que impossibilite o trabalho, entre em contato diretamente com a GTI pelo WhatsApp ou dirija-se pessoalmente à equipe de suporte. O chamado no sistema deve ser aberto mesmo assim para fins de registro.";

export const DEFAULT_TIPS = [
  "Descreva o problema com o máximo de detalhes possível.",
  "Informe a localização exata do equipamento (bloco, sala, andar).",
  "Não abra chamados duplicados para o mesmo problema — aguarde o retorno.",
  "Se o problema for urgente, informe no campo de descrição.",
  "Fique disponível no local após abrir o chamado para agilizar o atendimento presencial.",
  "Em caso de dúvida sobre o status, acesse a página de acompanhamento pelo protocolo.",
];

// Cores só onde carregam significado (as etapas do atendimento seguem as do restante do sistema)
export const STATUS_STEPS = [
  { icon: Ticket, tone: "bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400", label: "Aberto", desc: "Chamado registrado. A equipe de TI foi notificada e irá atender em breve." },
  { icon: Eye, tone: "bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400", label: "Visualizado", desc: "Um técnico visualizou o chamado e está organizando o atendimento." },
  { icon: Navigation, tone: "bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400", label: "Técnico a caminho", desc: "O técnico está se deslocando até você. Permaneça no local se possível." },
  { icon: Wrench, tone: "bg-violet-50 text-violet-600 dark:bg-violet-900/30 dark:text-violet-400", label: "Em atendimento", desc: "O técnico está trabalhando na resolução do seu problema agora." },
  { icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400", label: "Concluído", desc: "Problema resolvido. Você pode avaliar o atendimento recebido." },
];

export const SECTIONS = [
  { id: "abrir", label: "Abrir um chamado", icon: PlusCircle },
  { id: "acompanhar", label: "Acompanhar", icon: Search },
  { id: "status", label: "Status", icon: Clock },
  { id: "dicas", label: "Dicas", icon: Info },
  { id: "emergencias", label: "Emergências", icon: AlertTriangle },
];
