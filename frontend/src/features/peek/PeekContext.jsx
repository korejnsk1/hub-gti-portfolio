import { createContext, useCallback, useContext, useMemo, useRef } from "react";
import { useLocation, useSearchParams } from "react-router-dom";

// Painel lateral rápido ("peek"): clicar num cartão/linha abre um resumo à direita sem sair
// da tela. O item aberto fica na URL (?peek=t123 para chamado, ?peek=o45 para OS), então dá
// para compartilhar o link, recarregar e usar o botão voltar para fechar.
//
// Ctrl/Cmd/Shift+clique e o botão do meio continuam abrindo a página completa, como antes.
// As telas registram a lista visível (usePeekList) para as setas/j/k irem ao item vizinho.

const PARAM = "peek";
const PeekContext = createContext(null);

const PREFIX = { ticket: "t", os: "o", sector: "s" };
const KIND_OF = { t: "ticket", o: "os", s: "sector" };

// ?peek=t123 (chamado) · o45 (OS) · s7 (solicitação de um módulo de setor; o módulo vem da rota /setor/:code)
export function parsePeek(value) {
  const m = /^([tos])(\d+)$/.exec(value ?? "");
  return m ? { kind: KIND_OF[m[1]], id: Number(m[2]) } : null;
}

export function PeekProvider({ children }) {
  const [params, setParams] = useSearchParams();
  const current = parsePeek(params.get(PARAM));
  const listRef = useRef({ kind: null, ids: [] });

  // Última tela de lista visitada (sem o ?peek=), para o "voltar" das telas de detalhe: o histórico
  // do navegador não serve (abrir em outra aba ou pelo painel lateral deixa -1 sem destino útil)
  const location = useLocation();
  const backRef = useRef("/painel");
  if (!/^\/(painel\/(chamado|os)\/\d+|setor\/[^/]+\/solicitacao\/\d+)/.test(location.pathname)) {
    const q = new URLSearchParams(location.search);
    q.delete(PARAM);
    backRef.current = location.pathname + (q.toString() ? `?${q}` : "");
  }
  const backPath = useCallback(() => backRef.current, []);

  const open = useCallback((kind, id, { replace = false } = {}) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set(PARAM, `${PREFIX[kind]}${id}`);
      return next;
    }, { replace });
  }, [setParams]);

  const close = useCallback(() => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete(PARAM);
      return next;
    }, { replace: true });
  }, [setParams]);

  // Para o onClick de um <Link>: abre o painel, exceto quando o usuário pediu "abrir em outra aba"
  const handleClick = useCallback((e, kind, id) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    open(kind, id);
  }, [open]);

  const setList = useCallback((kind, ids) => { listRef.current = { kind, ids }; }, []);

  const step = useCallback((direction) => {
    if (!current) return;
    const { kind, ids } = listRef.current;
    if (kind !== current.kind) return;
    const next = ids[ids.indexOf(current.id) + direction];
    if (next != null) open(current.kind, next, { replace: true });
  }, [current, open]);

  // Vizinho de um item na lista que a tela de origem registrou (null se não houver lista ou ponta)
  const neighbor = useCallback((kind, id, direction) => {
    const list = listRef.current;
    if (list.kind !== kind) return null;
    const at = list.ids.indexOf(id);
    return at < 0 ? null : list.ids[at + direction] ?? null;
  }, []);
  const hasList = useCallback((kind, id) => listRef.current.kind === kind && listRef.current.ids.includes(id), []);

  const value = useMemo(
    () => ({ current, open, close, handleClick, setList, step, neighbor, hasList, backPath }),
    [current, open, close, handleClick, setList, step, neighbor, hasList, backPath],
  );
  return <PeekContext.Provider value={value}>{children}</PeekContext.Provider>;
}

const NOOP = { current: null, open() {}, close() {}, handleClick() {}, setList() {}, step() {}, neighbor: () => null, hasList: () => false, backPath: () => "/painel" };

// Fora do provider (ex.: testes) tudo vira no-op, e o clique segue o link normalmente
export function usePeek() {
  return useContext(PeekContext) ?? NOOP;
}

// A tela diz quais itens estão visíveis, na ordem, para a navegação por teclado do painel
export function usePeekList(kind, ids) {
  const { setList } = usePeek();
  const key = ids.join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useMemo(() => setList(kind, ids), [kind, key, setList]);
}
