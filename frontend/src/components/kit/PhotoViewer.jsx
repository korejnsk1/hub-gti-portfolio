import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, X } from "lucide-react";

// Visualizador de foto de perfil em tela cheia: a imagem grande, com o nome embaixo. Fecha com
// Esc, no X ou clicando fora. Vai para o <body> para não ficar presa a painéis com transformação
// ou overflow (como o painel lateral de usuários).

export default function PhotoViewer({ src, name, onClose }) {
  const closeRef = useRef(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    document.addEventListener("keydown", onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={name ? `Foto de ${name}` : "Foto de perfil"}
      className="motion-fade fixed inset-0 z-[60] flex flex-col items-center justify-center gap-4 bg-black/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div className="absolute right-4 top-4 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
        <a href={src} target="_blank" rel="noreferrer" title="Abrir em nova aba" aria-label="Abrir a foto em nova aba" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20">
          <ExternalLink size={16} />
        </a>
        <button ref={closeRef} type="button" onClick={onClose} aria-label="Fechar" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20">
          <X size={16} />
        </button>
      </div>

      <img
        src={src}
        alt={name ?? "Foto de perfil"}
        draggable={false}
        onClick={(e) => e.stopPropagation()}
        className="motion-pop max-h-[78vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl sm:min-h-[16rem]"
      />
      {name && <p className="text-sm font-medium text-white/85" onClick={(e) => e.stopPropagation()}>{name}</p>}
    </div>,
    document.body,
  );
}
