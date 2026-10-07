import { useState } from "react";
import { User } from "lucide-react";

// Avatar do usuário: foto quando houver (`src`) e, senão, as iniciais. A cor das iniciais vem
// de um hash do nome, então a mesma pessoa tem sempre a mesma cor em qualquer tela. Sem nome,
// mostra o ícone neutro de "ninguém atribuído". Se a foto falhar ao carregar, volta às iniciais.

const TONES = [
  "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300",
  "bg-pink-100 text-pink-700 dark:bg-pink-900/50 dark:text-pink-300",
  "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300",
  "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300",
  "bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300",
  "bg-violet-100 text-violet-700 dark:bg-violet-900/50 dark:text-violet-300",
  "bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300",
  "bg-teal-100 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300",
];

const SIZES = {
  sm: "h-5 w-5 text-[9px]",
  md: "h-6 w-6 text-[10px]",
  lg: "h-8 w-8 text-xs",
  xl: "h-9 w-9 text-xs",
};
const ICON_SIZE = { sm: 10, md: 12, lg: 14, xl: 16 };

export function initials(name) {
  const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function toneFor(name) {
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length];
}

export default function Avatar({ name, src, size = "md", ring = false, title, className = "" }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const base = `inline-flex shrink-0 items-center justify-center rounded-full font-medium select-none ${SIZES[size] ?? SIZES.md}`;
  const ringCls = ring ? "ring-2 ring-brand-500 ring-offset-1 ring-offset-white dark:ring-offset-gray-900" : "";

  if (src && !photoFailed) {
    return (
      <img
        src={src}
        alt={name ?? ""}
        title={title ?? name}
        onError={() => setPhotoFailed(true)}
        className={`${base} object-cover ${ringCls} ${className}`}
      />
    );
  }
  if (!name) {
    return (
      <span className={`${base} bg-slate-100 text-slate-400 dark:bg-gray-800 dark:text-gray-500 ${ringCls} ${className}`} title={title ?? "Sem técnico"}>
        <User size={ICON_SIZE[size] ?? 12} />
      </span>
    );
  }
  return (
    <span className={`${base} ${toneFor(name)} ${ringCls} ${className}`} title={title ?? name}>
      {initials(name)}
    </span>
  );
}
