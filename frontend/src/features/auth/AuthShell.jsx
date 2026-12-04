import { Link } from "react-router-dom";
import { AlertTriangle, BookOpen, Headset, Moon, Sun } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { useSeason } from "../seasonal/useSeason";
import { SeasonSnow } from "../seasonal/SeasonalDecor";

// Moldura das telas de acesso (entrar, criar conta, esqueci a senha, trocar senha): tudo centralizado
// numa coluna só — marca no alto, título, formulário e, no pé, a identificação da secretaria.
// Um brilho suave da cor da marca no topo dá profundidade sem competir com o formulário.

function ThemeToggle() {
  const { dark, toggle } = useTheme();
  return (
    <button
      type="button"
      onClick={toggle}
      title={dark ? "Modo claro" : "Modo escuro"}
      aria-label={dark ? "Ativar modo claro" : "Ativar modo escuro"}
      className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-white/70 hover:text-slate-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
    >
      {dark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  );
}

export default function AuthShell({ title, subtitle, children, wide = false, footer, notice }) {
  const { on: festive } = useSeason();
  return (
    <div className={`relative flex min-h-[calc(100vh-2.25rem)] flex-col overflow-hidden bg-canvas dark:bg-gray-950${festive ? " auth-season" : ""}`}>
      {festive && <SeasonSnow full />}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[28rem] bg-gradient-to-b from-brand-100/90 via-brand-50/40 to-transparent dark:from-brand-900/25 dark:via-brand-950/10" />

      {/* Aviso geral do sistema (configurado pela GTI): fixo no topo da tela, acima de tudo */}
      {notice && (
        <div role="status" className="relative z-10 border-b border-amber-200 bg-amber-50 px-4 py-2.5 dark:border-amber-700/50 dark:bg-amber-900/20">
          <p className="mx-auto flex max-w-3xl items-start justify-center gap-2 text-center text-sm text-amber-800 dark:text-amber-300">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" /> <span>{notice}</span>
          </p>
        </div>
      )}

      <header className="relative flex items-center justify-end gap-1 px-4 pt-4 sm:px-6">
        <Link to="/manual" className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm text-slate-500 transition hover:bg-white/70 hover:text-slate-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100">
          <BookOpen size={14} /> Manual
        </Link>
        <ThemeToggle />
      </header>

      <main className="relative flex flex-1 flex-col items-center justify-center px-4 pb-6 pt-2 sm:px-6">
        <div className={`auth-scope motion-rise w-full ${wide ? "max-w-xl" : "max-w-md"}`}>
          <div className="mb-7 flex flex-col items-center text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-card-md">
              <Headset size={26} />
            </span>
            <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900 dark:text-gray-50">HUB GTI</p>
            <p className="text-sm text-slate-500 dark:text-gray-400">Central de suporte de TI</p>
            {festive && <p className="season-greeting mt-1 text-xs font-medium tracking-wide">Boas festas · Equipe GTI</p>}
            <h1 className="mt-6 text-lg font-semibold text-slate-800 dark:text-gray-100">{title}</h1>
            {subtitle && <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-gray-400">{subtitle}</p>}
          </div>

          {children}
          {footer && <div className="mt-5">{footer}</div>}
        </div>
      </main>

      <div className="relative flex items-center justify-center gap-3 px-4 pb-5">
        <img src="/logo-governo-am.png" alt="" className="h-8 rounded-md bg-white px-1.5 py-0.5 object-contain shadow-card" />
        <p className="text-[11px] leading-snug text-slate-500 dark:text-gray-400">
          Secretaria de Estado (órgão de exemplo)
        </p>
      </div>
    </div>
  );
}
