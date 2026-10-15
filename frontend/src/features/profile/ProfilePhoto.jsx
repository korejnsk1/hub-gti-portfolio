import { useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { useSetUserPhoto } from "../../context/UserPhotosContext";
import Avatar from "../../components/kit/Avatar";
import PhotoCropper from "./PhotoCropper";

// Foto de perfil (técnico e administrador): escolher a imagem, enquadrar e salvar. A foto passa a
// aparecer em todo avatar do sistema — o evento "user:photo" avisa as outras telas abertas.

const MAX_RAW_BYTES = 12 * 1024 * 1024; // o recorte reduz antes de enviar; isto só evita arquivos absurdos

export default function ProfilePhoto() {
  const { user, refreshUser } = useAuth();
  const addToast = useToast();
  const setPhoto = useSetUserPhoto();
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);

  function pick(e) {
    const chosen = e.target.files?.[0];
    e.target.value = "";
    if (!chosen) return;
    if (!/^image\/(jpeg|png|webp)$/.test(chosen.type)) { setError("Use uma imagem JPG, PNG ou WebP."); return; }
    if (chosen.size > MAX_RAW_BYTES) { setError("Imagem muito grande."); return; }
    setError("");
    setFile(chosen);
  }

  async function save(dataUrl) {
    const { data } = await api.post("/users/me/photo", { photo: dataUrl });
    setPhoto(user.id, data.photoUrl);
    await refreshUser();
    setFile(null);
    addToast({ message: "Foto de perfil atualizada", type: "success" });
  }

  async function remove() {
    setRemoving(true);
    setError("");
    try {
      await api.delete("/users/me/photo");
      setPhoto(user.id, null);
      await refreshUser();
      addToast({ message: "Foto removida", type: "success" });
    } catch (e) {
      setError(e.response?.data?.error || "Não foi possível remover a foto");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <button type="button" onClick={() => inputRef.current?.click()} title="Alterar foto" aria-label="Alterar foto de perfil" className="group relative rounded-full">
        <Avatar name={user?.name} userId={user?.id} src={user?.photoUrl} size="2xl" />
        <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100"><Camera size={20} /></span>
      </button>
      <div className="space-y-1.5">
        <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={pick} />
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => inputRef.current?.click()} className="btn-secondary px-3 py-1.5 text-xs"><Camera size={14} /> {user?.photoUrl ? "Trocar foto" : "Escolher foto"}</button>
          {user?.photoUrl && (
            <button type="button" onClick={remove} disabled={removing} className="btn-secondary px-3 py-1.5 text-xs"><Trash2 size={14} /> Remover</button>
          )}
        </div>
        <p className="text-[11px] text-slate-400 dark:text-gray-500">JPG, PNG ou WebP. Sua foto aparece ao lado do seu nome no sistema.</p>
        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      </div>
      {file && <PhotoCropper file={file} onCancel={() => setFile(null)} onSave={save} />}
    </div>
  );
}
