// Ordenação e busca de uma coluna do quadro (botões no cabeçalho de cada coluna). Funções puras.
//   view:  { dir: null | "desc" | "asc", query: "" }   — dir null = a ordem que a tela já entrega
//   tools: { date(item) → data, text(item) → string | string[] }

export const SORT_CYCLE = [null, "desc", "asc"];

export const nextSort = (dir) => SORT_CYCLE[(SORT_CYCLE.indexOf(dir ?? null) + 1) % SORT_CYCLE.length];

// Sem acento e em minúsculas: "Manutenção" acha "manutencao"
export const fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Todas as palavras da busca precisam aparecer em algum texto do item, em qualquer ordem
export function matchesQuery(item, query, text) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = fold([].concat(text(item) ?? []).filter((v) => v != null && v !== "").join(" "));
  return words.every((w) => haystack.includes(w));
}

const time = (v) => {
  const t = v ? new Date(v).getTime() : NaN;
  return Number.isNaN(t) ? null : t;
};

// `keep(item)` = sempre aparece, mesmo fora da busca (ex.: cartão que acabou de ser solto na coluna)
export function applyColumnView(items, view, tools, keep = () => false) {
  if (!tools || !view) return items;
  const query = view.query?.trim();
  let out = query ? items.filter((i) => keep(i) || matchesQuery(i, query, tools.text)) : items;
  if (view.dir) {
    const sign = view.dir === "asc" ? 1 : -1;
    // Item sem data vai para o fim nas duas direções; empate mantém a ordem da tela
    out = out
      .map((item, idx) => ({ item, idx, t: time(tools.date(item)) }))
      .sort((a, b) => {
        if (a.t == null || b.t == null) return (a.t == null) - (b.t == null) || a.idx - b.idx;
        return sign * (a.t - b.t) || a.idx - b.idx;
      })
      .map((x) => x.item);
  }
  return out;
}
