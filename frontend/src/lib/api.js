import axios from "axios";

export const api = axios.create({
  baseURL: "/api",
  withCredentials: true, // envia o cookie httpOnly automaticamente
});

// Quem sabe quem está logado é o AuthContext: ele registra o tratamento aqui (evita import circular)
let sessionExpiredHandler = null;
export function setSessionExpiredHandler(handler) { sessionExpiredHandler = handler; }
export function notifySessionExpired() { sessionExpiredHandler?.(); }

api.interceptors.response.use(
  (res) => res,
  (err) => {
    // Já na tela de troca, recarregar só dispara de novo as mesmas chamadas bloqueadas dos
    // providers globais — vira reload infinito
    if (
      err.response?.status === 403 &&
      err.response?.data?.code === "MUST_CHANGE_PASSWORD" &&
      window.location.pathname !== "/trocar-senha"
    ) {
      window.location.replace("/trocar-senha");
    }
    if (err.response?.status === 401) notifySessionExpired();
    return Promise.reject(err);
  }
);
