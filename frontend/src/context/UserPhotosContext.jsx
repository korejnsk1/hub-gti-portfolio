import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "./AuthContext";
import { useSocket } from "./SocketContext";

// Fotos de perfil por id de usuário. As da equipe (técnicos e administradores) vêm da lista de
// técnicos, carregada uma vez por sessão, e a do próprio usuário (qualquer função) vem do cadastro dele; o evento "user:photo" mantém tudo em dia quando alguém
// troca a foto. O Avatar consulta este mapa pelo `userId`, então qualquer tela que já mostre o
// avatar de um técnico passa a mostrar a foto sem mudar mais nada.

const NONE = { photos: {}, set() {} };
const UserPhotosContext = createContext(NONE);

export function UserPhotosProvider({ children }) {
  const { user } = useAuth();
  const socket = useSocket();
  const [photos, setPhotos] = useState({});

  const set = useCallback((id, url) => {
    setPhotos((prev) => {
      if ((prev[id] ?? null) === (url ?? null)) return prev;
      const next = { ...prev };
      if (url) next[id] = url; else delete next[id];
      return next;
    });
  }, []);

  useEffect(() => {
    if (!user?.id) { setPhotos({}); return; }
    // /technicians é bloqueado até a troca de senha obrigatória; carrega depois dela
    if (user.mustChangePassword) return;
    let alive = true;
    api.get("/technicians")
      .then(({ data }) => {
        if (!alive) return;
        const map = {};
        for (const t of data) if (t.photoUrl) map[t.id] = t.photoUrl;
        // Mantém a foto do próprio usuário, que a lista de técnicos não traz se ele não for da equipe
        setPhotos((prev) => (prev[user.id] ? { ...map, [user.id]: prev[user.id] } : map));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [user?.id, user?.mustChangePassword]);

  // A foto do próprio usuário (qualquer função) vem do /auth/me
  useEffect(() => {
    if (user?.id) set(user.id, user.photoUrl ?? null);
  }, [user?.id, user?.photoUrl, set]);

  useEffect(() => {
    const s = socket?.current;
    if (!s) return undefined;
    const onPhoto = (p) => { if (p?.id != null) set(p.id, p.photoUrl); };
    s.on("user:photo", onPhoto);
    return () => s.off("user:photo", onPhoto);
  }, [socket, set]);

  const value = useMemo(() => ({ photos, set }), [photos, set]);
  return <UserPhotosContext.Provider value={value}>{children}</UserPhotosContext.Provider>;
}

export const useUserPhoto = (id) => {
  const { photos } = useContext(UserPhotosContext);
  return id == null ? null : photos[id] ?? null;
};
export const useSetUserPhoto = () => useContext(UserPhotosContext).set;
