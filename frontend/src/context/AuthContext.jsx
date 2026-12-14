import { createContext, useContext, useEffect, useRef, useState } from "react";
import { api, setSessionExpiredHandler } from "../lib/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expiredCount, setExpiredCount] = useState(0); // cada sessão expirada soma 1 (dispara o aviso)
  const userRef = useRef(user);
  const checking = useRef(false);
  userRef.current = user;

  // Só vale para quem estava logado. O /auth/me confirma antes de sair: um 401 atrasado (ex.: cookie
  // reemitido na troca de senha) não derruba a sessão boa, e várias falhas juntas geram um aviso só.
  // Sem o usuário, as rotas protegidas levam ao login com ?next=; as páginas públicas ficam onde estão.
  useEffect(() => {
    setSessionExpiredHandler(async () => {
      if (!userRef.current || checking.current) return;
      checking.current = true;
      try {
        await api.get("/auth/me");
      } catch (e) {
        if (e.response?.status === 401 && userRef.current) {
          userRef.current = null;
          setUser(null);
          setExpiredCount((n) => n + 1);
        }
      } finally {
        checking.current = false;
      }
    });
    return () => setSessionExpiredHandler(null);
  }, []);

  useEffect(() => {
    api.get("/auth/me")
      .then((r) => setUser(r.data))
      .catch(() => {}) // sem cookie válido — permanece deslogado
      .finally(() => setLoading(false));
  }, []);

  async function login(cpf, password) {
    const { data } = await api.post("/auth/login", { cpf, password });
    setUser(data.user);
    return data.user;
  }

  async function logout() {
    userRef.current = null; // 401 de requisição em voo durante a saída não é sessão expirada
    await api.post("/auth/logout").catch(() => {});
    setUser(null);
  }

  function refreshUser() {
    return api.get("/auth/me").then((r) => setUser(r.data));
  }

  return (
    <AuthContext.Provider value={{ user, loading, expiredCount, login, logout, refreshUser, setUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
