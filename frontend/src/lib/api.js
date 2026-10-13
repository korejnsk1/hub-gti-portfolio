import axios from "axios";

export const api = axios.create({
  baseURL: "/api",
  withCredentials: true, // envia o cookie httpOnly automaticamente
});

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
    return Promise.reject(err);
  }
);
