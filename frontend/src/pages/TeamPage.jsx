import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ExternalLink } from "lucide-react";

const TEAM = [
  {
    name:     "Gabriel Nery",
    role:     "Gerente de Tecnlogia da Informação",
    linkedin: "https://www.linkedin.com/in/gabriel-nery-b87a0b258/",
    avatar:   "https://unavatar.io/linkedin/gabriel-nery-b87a0b258",
    initials: "GN",
    gradient: "linear-gradient(135deg, #06b6d4, #3b82f6)",
  },
  {
    name:     "Guilherme Oliveira",
    role:     "Idealizador & Desenvolvedor",
    linkedin: "https://www.linkedin.com/in/oliveiraguilherme03",
    avatar:   "https://unavatar.io/linkedin/oliveiraguilherme03",
    initials: "GO",
    gradient: "linear-gradient(135deg, #a855f7, #ec4899)",
    highlight: true,
  },
  {
    name:     "Ricardo Costa",
    role:     "Desenvolvedor & Analista de Cibersegurança",
    linkedin: "https://www.linkedin.com/in/termist0r",
    avatar:   "https://unavatar.io/linkedin/termist0r",
    initials: "RC",
    gradient: "linear-gradient(135deg, #22c55e, #15803d)",
  },
];

function Avatar({ member }) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      className="h-14 w-14 sm:h-28 sm:w-28 rounded-full p-0.5 shadow-lg shrink-0"
      style={{ background: member.gradient }}
    >
      <div className="h-full w-full rounded-full bg-slate-900 flex items-center justify-center overflow-hidden">
        {failed ? (
          <span className="text-xs sm:text-2xl font-bold text-white">{member.initials}</span>
        ) : (
          <img
            src={member.avatar}
            alt={member.name}
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
          />
        )}
      </div>
    </div>
  );
}

function LinkedinIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/>
      <rect x="2" y="9" width="4" height="12"/>
      <circle cx="4" cy="4" r="2"/>
    </svg>
  );
}

export default function TeamPage() {
  const navigate = useNavigate();

  return (
    <div className="relative min-h-screen flex flex-col overflow-hidden bg-gradient-to-br from-slate-950 via-gray-900 to-indigo-950 text-white">

      {/* Grid de pontos sutil no fundo */}
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage: "radial-gradient(circle at 1px 1px, rgb(96 165 250 / .08) 1px, transparent 0)",
          backgroundSize: "22px 22px",
        }}
      />

      {/* Glow decorativo */}
      <div className="pointer-events-none absolute -top-32 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-brand-500/20 blur-[100px]" />

      <button
        onClick={() => navigate(-1)}
        className="absolute top-5 left-5 z-10 flex items-center gap-1.5 text-slate-400 hover:text-white text-sm font-medium transition-all hover:-translate-x-0.5"
      >
        <ArrowLeft size={16} />
        Voltar
      </button>

      {/* ── Hero ── */}
      <div className="relative z-10 flex flex-col items-center text-center px-4 pt-20 pb-10 md:pt-24 md:pb-12">
        <h1 className="animate-float text-3xl md:text-5xl font-black tracking-wide bg-gradient-to-r from-brand-400 to-emerald-400 bg-clip-text text-transparent">
          HUB GTI - ORGAO
        </h1>
        <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate-400">
          Desenvolvido pelo time de Desenvolvimento da<br />
          Secretaria de Estado (órgão de exemplo) — ORGAO
        </p>
      </div>

      {/* ── Cards ── */}
      <div className="relative z-10 flex-1 flex flex-col items-center px-4 pb-16">
        <p className="mb-8 text-xs font-bold uppercase tracking-[0.2em] text-brand-400">
          Equipe
        </p>

        <div className="grid grid-cols-3 gap-2 sm:gap-5 max-w-4xl w-full">
          {TEAM.map((member) => (
            <div
              key={member.name}
              className="flex flex-col items-center text-center rounded-xl sm:rounded-2xl border border-white/10 bg-slate-800/40 px-2 py-4 sm:px-6 sm:py-8 backdrop-blur-md shadow-2xl shadow-black/25 transition-all duration-200 hover:-translate-y-1 hover:border-brand-400/40 hover:shadow-brand-500/15"
            >
              <Avatar member={member} />

              <h2 className="mt-2 sm:mt-4 text-[11px] sm:text-base font-extrabold text-white leading-tight">
                {member.name}
              </h2>
              <p className="mt-1 mb-2 sm:mb-5 text-[9px] sm:text-xs font-medium text-slate-400 leading-tight sm:min-h-[2.5rem] sm:flex sm:items-center">
                {member.role}
              </p>

              <a
                href={member.linkedin}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-1 sm:gap-2 rounded-full bg-[#0A66C2] hover:bg-[#004182] active:scale-[.98] text-white text-[9px] sm:text-xs font-bold px-1.5 py-1.5 sm:px-4 sm:py-2.5 transition-all"
              >
                <LinkedinIcon size={11} />
                <span className="hidden sm:inline">Ver </span>LinkedIn
                <ExternalLink size={9} className="hidden sm:inline opacity-70" />
              </a>
            </div>
          ))}
        </div>
      </div>

      {/* ── Rodapé ── */}
      <div className="relative z-10 flex flex-col items-center gap-1 pb-8 text-center">
        <p className="text-xs text-slate-500">
          © {new Date().getFullYear()} GTI · ORGAO — Todos os direitos reservados
        </p>
        <p className="text-xs font-semibold text-slate-500">
          {"</>"} Desenvolvido pela Gerência de Tecnologia da Informação - GTI
        </p>
      </div>
    </div>
  );
}
