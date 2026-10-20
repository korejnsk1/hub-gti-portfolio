import { useState } from "react";
import { User } from "lucide-react";
import PhotoViewer from "./PhotoViewer";
import { useUserPhoto } from "../../context/UserPhotosContext";

// Avatar do usuário: foto quando houver (`src`) e, senão, as iniciais. A cor das iniciais vem
// de um hash do nome, então a mesma pessoa tem sempre a mesma cor em qualquer tela. Com `userId`,
// a foto de perfil do técnico vem do mapa de fotos (UserPhotosContext), sem cada tela precisar buscá-la. Sem nome,
// mostra o ícone neutro de "ninguém atribuído". Se a foto falhar ao carregar, volta às iniciais.
// Com `zoomable`, a foto vira um botão que a abre ampliada (só vale quando há foto para ampliar).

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
  "2xl": "h-20 w-20 text-2xl",
  "3xl": "h-14 w-14 text-lg",
};
const ICON_SIZE = { sm: 10, md: 12, lg: 14, xl: 16, "2xl": 32, "3xl": 24 };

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

export default function Avatar({ name, src, userId, size = "md", ring = false, title, className = "", zoomable = false }) {
  const mapped = useUserPhoto(userId);
  const photo = src || mapped;
  // Guarda a URL que falhou (e não um booleano): ao trocar de foto, a nova é tentada de novo
  const [failedUrl, setFailedUrl] = useState(null);
  const [viewing, setViewing] = useState(false);
  const base = `inline-flex shrink-0 items-center justify-center rounded-full font-medium select-none ${SIZES[size] ?? SIZES.md}`;
  const ringCls = ring ? "ring-2 ring-brand-500 ring-offset-1 ring-offset-white dark:ring-offset-gray-900" : "";

  if (photo && failedUrl !== photo) {
    const img = (
      <img
        src={photo}
        alt={name ?? ""}
        title={zoomable ? undefined : title ?? name}
        onError={() => setFailedUrl(photo)}
        className={`${base} object-cover ${ringCls} ${className}`}
      />
    );
    if (!zoomable) return img;
    return (
      <>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setViewing(true); }}
          title="Ampliar foto"
          aria-label={`Ampliar foto de ${name ?? "perfil"}`}
          className="inline-flex shrink-0 cursor-zoom-in rounded-full transition hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-900"
        >
          {img}
        </button>
        {viewing && <PhotoViewer src={photo} name={name} onClose={() => setViewing(false)} />}
      </>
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
