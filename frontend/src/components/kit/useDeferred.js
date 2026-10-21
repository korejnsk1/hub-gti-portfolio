import { useCallback, useEffect, useRef, useState } from "react";

// Pergunta por diálogo que devolve uma Promise (ex.: arrastar um cartão pede um motivo antes de mudar
// o status). `ask(data)` abre e espera; o diálogo chama `settle(valor)` ao confirmar ou `settle(null)`
// ao fechar. Uma pergunta nova responde a anterior com null, e sair da tela também.
export default function useDeferred() {
  const [current, setCurrent] = useState(null);
  const resolver = useRef(null);

  const settle = useCallback((value) => {
    const resolve = resolver.current;
    resolver.current = null;
    setCurrent(null);
    resolve?.(value);
  }, []);

  const ask = useCallback((data) => new Promise((resolve) => {
    resolver.current?.(null);
    resolver.current = resolve;
    setCurrent(data);
  }), []);

  useEffect(() => () => resolver.current?.(null), []);

  return { current, ask, settle };
}
