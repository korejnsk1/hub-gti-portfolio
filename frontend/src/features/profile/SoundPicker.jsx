import { useState } from "react";
import { Play, Trash2, Upload, Volume2 } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { CUSTOM_THEME_ID, SOUND_THEMES, getSelectedThemeId, setSelectedThemeId } from "../../lib/sounds";

// Som dos avisos: temas prontos para todos e, para técnico/admin, um áudio próprio (1 por conta).
// A escolha é guardada neste aparelho.

const MAX_BYTES = 2.2 * 1024 * 1024;

function Option({ active, label, desc, onSelect, children }) {
  return (
    <div className={`flex items-center gap-1 rounded-xl ring-1 transition ${active ? "bg-brand-50 ring-brand-600 dark:bg-brand-900/20" : "bg-slate-50 ring-slate-200 hover:bg-slate-100 dark:bg-gray-800/60 dark:ring-gray-700 dark:hover:bg-gray-800"}`}>
      <button type="button" role="radio" aria-checked={active} onClick={onSelect} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-4 py-3 text-left">
        <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${active ? "border-brand-600" : "border-slate-300 dark:border-gray-600"}`}>
          {active && <span className="h-2 w-2 rounded-full bg-brand-600" />}
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-medium text-slate-800 dark:text-gray-100">{label}</span>
          <span className="mt-0.5 block text-xs leading-snug text-slate-400 dark:text-gray-500">{desc}</span>
        </span>
      </button>
      <div className="flex shrink-0 items-center pr-2">{children}</div>
    </div>
  );
}

const iconBtn = "rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-brand-600 dark:text-gray-500 dark:hover:bg-gray-700 dark:hover:text-brand-400";

export default function SoundPicker() {
  const { user, refreshUser } = useAuth();
  const [theme, setTheme] = useState(() => getSelectedThemeId());
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const canCustom = user?.role === "TECHNICIAN" || user?.role === "ADMIN";

  function choose(id) { setTheme(id); setSelectedThemeId(id); }

  function upload(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("audio/")) return setError("Selecione um arquivo de áudio (MP3, WAV, OGG ou M4A).");
    if (file.size > MAX_BYTES) return setError("Áudio muito grande. Máximo ~2 MB.");
    setError("");
    setUploading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await api.post("/users/me/notification-sound", { audio: reader.result });
        await refreshUser();
        choose(CUSTOM_THEME_ID);
      } catch (err) {
        setError(err.response?.data?.error || "Erro ao enviar áudio");
      } finally { setUploading(false); }
    };
    reader.onerror = () => { setError("Erro ao ler o arquivo"); setUploading(false); };
    reader.readAsDataURL(file);
  }

  async function removeCustom() {
    try {
      await api.delete("/users/me/notification-sound");
      await refreshUser();
      if (theme === CUSTOM_THEME_ID) choose("sinos");
    } catch { setError("Erro ao remover áudio"); }
  }

  return (
    <section aria-labelledby="sound-h" className="card p-5">
      <h2 id="sound-h" className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300"><Volume2 size={15} /> Som dos avisos</h2>
      <div role="radiogroup" aria-labelledby="sound-h" className="grid grid-cols-1 gap-2 xl:grid-cols-2">
        {SOUND_THEMES.map((t) => (
          <Option key={t.id} active={theme === t.id} label={t.label} desc={t.desc} onSelect={() => choose(t.id)}>
            {t.id !== "silencioso" && <button type="button" title="Testar som" aria-label={`Testar som ${t.label}`} onClick={() => { try { t.play(); } catch { /* sem áudio */ } }} className={iconBtn}><Play size={13} /></button>}
          </Option>
        ))}
        {canCustom && user.hasCustomNotificationSound && (
          <Option active={theme === CUSTOM_THEME_ID} label="Meu áudio" desc="Arquivo enviado por você" onSelect={() => choose(CUSTOM_THEME_ID)}>
            <button type="button" title="Testar som" aria-label="Testar meu áudio" onClick={() => new Audio("/api/users/me/notification-sound").play().catch(() => {})} className={iconBtn}><Play size={13} /></button>
            <button type="button" title="Remover áudio" aria-label="Remover meu áudio" onClick={removeCustom} className={`${iconBtn} hover:text-red-600 dark:hover:text-red-400`}><Trash2 size={13} /></button>
          </Option>
        )}
      </div>

      {canCustom && (
        <div className="mt-3 border-t border-slate-100 pt-3 dark:border-gray-700/60">
          <label className={`inline-flex cursor-pointer items-center gap-2 text-sm font-medium transition ${uploading ? "pointer-events-none opacity-60" : "text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300"}`}>
            <Upload size={14} />
            {uploading ? "Enviando..." : user.hasCustomNotificationSound ? "Substituir meu áudio" : "Enviar meu áudio"}
            <input type="file" accept="audio/*" className="hidden" onChange={upload} disabled={uploading} />
          </label>
          <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">MP3, WAV, OGG ou M4A — máximo ~2 MB. Apenas 1 áudio por conta.</p>
          {error && <p role="alert" className="mt-1 text-xs text-red-500 dark:text-red-400">{error}</p>}
        </div>
      )}
      {!canCustom && error && <p role="alert" className="mt-2 text-xs text-red-500 dark:text-red-400">{error}</p>}
      <p className="mt-3 text-xs text-slate-400 dark:text-gray-500">Preferência salva neste aparelho.</p>
    </section>
  );
}
