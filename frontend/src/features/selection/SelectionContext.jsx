import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

// Seleção de cartões para ações em lote. Cada tela que oferece o lote envolve o quadro num
// SelectionProvider; os cartões consultam o contexto e, fora dele (ex.: Pendências), não mostram
// caixa de seleção. A seleção é um modo que o usuário liga no botão "Selecionar" da barra de
// filtros: desligado, os cartões ficam limpos e o clique abre o painel como sempre; ligado, as
// caixas aparecem e o clique no cartão marca/desmarca.

const NONE = { enabled: false, active: false, toggleMode() {}, ids: [], count: 0, has: () => false, toggle() {}, clear() {}, set() {}, handleClick: () => false };
const SelectionContext = createContext(NONE);

// `resetKey` mudou → sai do modo de seleção e descarta a seleção (ex.: a tela trocou de visão);
// `clearKey` mudou → só descarta a seleção (ex.: os filtros mudaram e a lista exibida é outra).
// Nenhum dos dois remonta a tela: quem digita num filtro não perde o foco.
export function SelectionProvider({ children, resetKey, clearKey }) {
  const [ids, setIds] = useState([]);
  const [active, setActive] = useState(false);

  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    setIds([]); setActive(false);
  }, [resetKey]);
  const firstClear = useRef(true);
  useEffect(() => {
    if (firstClear.current) { firstClear.current = false; return; }
    setIds([]);
  }, [clearKey]);

  const toggle = useCallback((id) => setIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])), []);
  const clear = useCallback(() => setIds([]), []);
  const set = useCallback((next) => setIds([...new Set(next)]), []);

  // Desligar o modo descarta a seleção
  const toggleMode = useCallback(() => {
    setActive((on) => { if (on) setIds([]); return !on; });
  }, []);

  // Esc: primeiro limpa a seleção; com ela vazia, sai do modo (exceto enquanto se digita)
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      const el = e.target;
      const typing = el?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el?.tagName);
      if (e.key !== "Escape" || typing) return;
      if (ids.length > 0) setIds([]); else setActive(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, ids.length]);

  // Para o onClick de um cartão: em modo de seleção, o clique simples marca/desmarca em vez de abrir.
  // Ctrl/Cmd/Shift+clique seguem abrindo em outra aba. Devolve true quando tratou o clique.
  const handleClick = useCallback((e, id) => {
    if (!active || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
    e.preventDefault();
    toggle(id);
    return true;
  }, [active, toggle]);

  const value = useMemo(() => ({
    enabled: true, active, toggleMode, ids, count: ids.length, has: (id) => ids.includes(id), toggle, clear, set, handleClick,
  }), [active, toggleMode, ids, toggle, clear, set, handleClick]);
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

export const useSelection = () => useContext(SelectionContext);

// Envolve uma tela com a seleção só quando ela oferece ações em lote (ver resetKey/clearKey acima).
export function SelectionScope({ enabled, resetKey, clearKey, children }) {
  return enabled ? <SelectionProvider resetKey={resetKey} clearKey={clearKey}>{children}</SelectionProvider> : children;
}
