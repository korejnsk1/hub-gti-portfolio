import { useNavigate } from "react-router-dom";
import { Code2 } from "lucide-react";

export default function Footer() {
  const navigate = useNavigate();

  return (
    <footer className="flex h-9 items-center justify-center border-t border-slate-200 bg-white text-center dark:border-gray-800 dark:bg-gray-900">
      <button
        onClick={() => navigate("/equipe")}
        className="inline-flex items-center gap-1.5 text-xs text-slate-400 dark:text-gray-500 hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
      >
        <Code2 size={14} />
        Desenvolvido pela Gerência de Tecnologia da Informação - GTI · ORGAO
      </button>
    </footer>
  );
}
