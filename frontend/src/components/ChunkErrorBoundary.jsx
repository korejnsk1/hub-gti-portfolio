import { Component } from "react";

const RELOAD_FLAG_KEY = "hd_chunk_reload_attempted";

// Depois de um deploy (docker compose build/up), o nginx passa a servir arquivos JS com hash
// novo e apaga os antigos. Quem já tinha o app aberto na aba, ao navegar pra uma página cujo
// chunk (React.lazy) ainda não tinha sido baixado, tenta buscar o arquivo antigo — que não
// existe mais (404) — e o import() dinâmico rejeita. Sem um error boundary, esse erro sobe até
// derrubar a árvore inteira do React, deixando só o fundo da página (nenhum componente
// montado) até a pessoa dar F5 manualmente. Esse boundary detecta esse caso específico e
// recarrega a página sozinho (uma vez só, pra não entrar em loop se o erro for outra coisa).
function isChunkLoadError(error) {
  const msg = String(error?.message || error || "");
  return /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|failed to import/i.test(msg);
}

export default class ChunkErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, reloading: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    if (isChunkLoadError(error) && !sessionStorage.getItem(RELOAD_FLAG_KEY)) {
      sessionStorage.setItem(RELOAD_FLAG_KEY, "1");
      this.setState({ reloading: true });
      window.location.reload();
    }
  }

  render() {
    if (this.state.hasError) {
      // Reload automático já disparado (componentDidCatch) e em andamento — evita piscar
      // uma tela de erro só pra sumir 1 segundo depois quando ele completar. Se já tentamos
      // recarregar antes nesta aba (flag) e o erro persiste, cai pro fallback manual abaixo
      // em vez de ficar em branco pra sempre.
      if (this.state.reloading) return null;

      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-950 p-4">
          <div className="max-w-sm text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-gray-300">
              Ocorreu um erro ao carregar a página.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition"
            >
              Recarregar página
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
