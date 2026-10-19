import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Camera, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import Avatar from "../../components/kit/Avatar";
import { manualPending } from "../manual/ManualWelcome";

// Aviso de novidade: agora todo usuário pode ter foto de perfil. Aparece uma única vez por usuário
// (neste aparelho), com "Ignorar" ou o atalho para o perfil; quem já tem foto nem chega a ver.

const keyFor = (id) => `photo_tutorial_seen_${id}`;

function seen(id) { try { return !!localStorage.getItem(keyFor(id)); } catch { return true; } }
function markSeen(id) { try { if (id) localStorage.setItem(keyFor(id), "1"); } catch { /* sem armazenamento */ } }

const STEPS = [
  "Abra o seu perfil pelo menu lateral (seu nome, no canto de baixo)",
  "Clique em “Escolher foto” e selecione uma imagem JPG, PNG ou WebP",
  "Enquadre do jeito que preferir e salve",
];

export default function PhotoTutorial() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const primaryRef = useRef(null);

  const eligible = !!user && !user.photoUrl && pathname !== "/perfil" && !seen(user.id) && !manualPending(user);

  useEffect(() => {
    if (user?.photoUrl) markSeen(user.id); // já usa foto: não há o que ensinar, nem depois
  }, [user?.id, user?.photoUrl]);

  useEffect(() => {
    if (!eligible || open) return undefined;
    const t = setTimeout(() => setOpen(true), 900);
    return () => clearTimeout(t);
  }, [eligible, open]);

  useEffect(() => {
    if (!open) return undefined;
    primaryRef.current?.focus();
    const onKey = (e) => { if (e.key === "Escape") dismiss(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function dismiss() {
    markSeen(user?.id);
    setOpen(false);
  }

  if (!open || !user) return null;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="photo-tutorial-title" className="motion-fade fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="card motion-pop w-full max-w-md space-y-5 p-6">
        <div className="flex items-start justify-between gap-3">
          <span className="rounded-full bg-brand-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">Novidade</span>
          <button type="button" onClick={dismiss} aria-label="Fechar" className="text-slate-400 transition hover:text-slate-600 dark:hover:text-gray-200"><X size={18} /></button>
        </div>

        <div className="flex flex-col items-center gap-4 text-center">
          <div className="relative">
            <Avatar name={user.name} userId={user.id} size="2xl" />
            <span className="absolute -bottom-1 -right-1 flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 text-white shadow-card-md ring-4 ring-white dark:ring-gray-900"><Camera size={16} /></span>
          </div>
          <div>
            <h2 id="photo-tutorial-title" className="text-lg font-bold text-slate-900 dark:text-gray-100">Agora você pode ter uma foto de perfil</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-500 dark:text-gray-400">
              Todos os usuários do sistema podem escolher uma foto. Ela aparece nos chamados, nas mensagens e nas listas, para a equipe te reconhecer mais fácil.
            </p>
          </div>
        </div>

        <ol className="space-y-2.5">
          {STEPS.map((text, i) => (
            <li key={text} className="flex items-start gap-3 text-sm text-slate-600 dark:text-gray-300">
              <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-semibold text-slate-600 dark:bg-gray-800 dark:text-gray-300">{i + 1}</span>
              <span>{text}</span>
            </li>
          ))}
        </ol>

        <div className="flex flex-col gap-2">
          <Link ref={primaryRef} to="/perfil" onClick={dismiss} className="btn-primary w-full"><Camera size={15} /> Adicionar minha foto</Link>
          <button type="button" onClick={dismiss} className="py-1.5 text-sm text-slate-500 transition hover:text-slate-700 dark:text-gray-400 dark:hover:text-gray-200">Ignorar</button>
        </div>
        <p className="text-center text-xs text-slate-400 dark:text-gray-500">Este aviso aparece só uma vez. Você pode mudar a foto quando quiser em Meu perfil.</p>
      </div>
    </div>
  );
}
