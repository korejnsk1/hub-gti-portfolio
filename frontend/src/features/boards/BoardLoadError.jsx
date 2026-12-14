import { Alert } from "../../components/ui";

export default function BoardLoadError({ error, stale, onRetry, loading, options }) {
  if (!error && !options.error) return null;
  const retrying = (error && loading) || (options.error && options.loading);
  const message = !error
    ? "Não foi possível carregar as opções dos filtros."
    : stale
      ? "Não foi possível atualizar. Os dados exibidos podem estar desatualizados."
      : "Não foi possível carregar os dados.";

  function retry() {
    return Promise.all([error && onRetry(), options.error && options.reload()]);
  }

  return (
    <div role="alert">
      <Alert message={
        <span className="flex flex-wrap items-center gap-2">
          {message}
          <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={retry} disabled={retrying}>
            Tentar de novo
          </button>
        </span>
      } />
    </div>
  );
}
