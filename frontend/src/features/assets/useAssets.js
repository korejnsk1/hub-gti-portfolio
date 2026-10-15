import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../lib/api";
import { NAV_STORAGE_KEY, PAGE_SIZE } from "./constants";

// Dados do Parqueamento: estrutura do catálogo (departamento > categoria > subcategoria), os
// filtros (catálogo, status, busca, setor), a lista paginada e os contadores. Os contadores vêm
// de uma única chamada (/assets/counts) e por isso as abas do catálogo mostram quantos itens há
// em cada ramo já considerando a busca e o status escolhidos.

function readNav() {
  try { return JSON.parse(sessionStorage.getItem(NAV_STORAGE_KEY)) || {}; } catch { return {}; }
}

function useDebounced(value, ms) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export default function useAssets() {
  const [catalog, setCatalog] = useState({ departments: [], categories: [], subcategories: [], loaded: false });
  const initial = useRef(readNav()).current;
  const [nav, setNav] = useState({ dept: initial.dept?.id ?? null, cat: initial.cat?.id ?? null, sub: initial.sub?.id ?? null });
  const [search, setSearch] = useState("");
  const [setor, setSetor] = useState("");
  const [status, setStatus] = useState("");

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({ byStatus: {}, bySubcategory: {}, total: 0 });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const requestRef = useRef(0);

  useEffect(() => {
    Promise.all([api.get("/asset-departments"), api.get("/asset-categories"), api.get("/asset-subcategories")])
      .then(([d, c, s]) => setCatalog({ departments: d.data, categories: c.data, subcategories: s.data, loaded: true }))
      .catch(() => { setCatalog((p) => ({ ...p, loaded: true })); setError("Erro ao carregar o catálogo"); });
  }, []);

  // Lembra a posição no catálogo (AssetDetailPage usa o mesmo formato para o "Voltar")
  useEffect(() => {
    if (!catalog.loaded) return;
    const dept = catalog.departments.find((d) => d.id === nav.dept) ?? null;
    const cat = catalog.categories.find((c) => c.id === nav.cat) ?? null;
    const sub = catalog.subcategories.find((s) => s.id === nav.sub) ?? null;
    try { sessionStorage.setItem(NAV_STORAGE_KEY, JSON.stringify({ dept, cat, sub })); } catch { /* sem storage */ }
  }, [nav, catalog]);

  // Um ramo que não existe mais (ou foi desativado) é descartado em vez de listar "nada"
  useEffect(() => {
    if (!catalog.loaded) return;
    const sub = catalog.subcategories.find((s) => s.id === nav.sub);
    const cat = catalog.categories.find((c) => c.id === (sub?.categoryId ?? nav.cat));
    const dept = catalog.departments.find((d) => d.id === (cat?.departmentId ?? nav.dept));
    const next = { dept: dept?.id ?? null, cat: cat?.id ?? null, sub: sub?.id ?? null };
    if (next.dept !== nav.dept || next.cat !== nav.cat || next.sub !== nav.sub) setNav(next);
  }, [catalog, nav]);

  const debSearch = useDebounced(search.trim(), 300);
  const debSetor = useDebounced(setor.trim(), 300);

  const params = useMemo(() => {
    const p = {};
    if (nav.sub) p.subcategoryId = nav.sub;
    else if (nav.cat) p.categoryId = nav.cat;
    else if (nav.dept) p.departmentId = nav.dept;
    if (status) p.status = status;
    if (debSearch) p.search = debSearch;
    if (debSetor) p.setor = debSetor;
    return p;
  }, [nav, status, debSearch, debSetor]);
  const paramsKey = JSON.stringify(params);

  const load = useCallback(async () => {
    const id = ++requestRef.current;
    setLoading(true);
    setError("");
    try {
      const [list, cnt] = await Promise.all([
        api.get("/assets", { params: { ...params, limit: PAGE_SIZE, page: 1 } }),
        api.get("/assets/counts", { params }),
      ]);
      if (id !== requestRef.current) return; // chegou uma busca mais nova
      setItems(list.data.assets);
      setTotal(list.data.total);
      setCounts(cnt.data);
    } catch {
      if (id === requestRef.current) setError("Erro ao carregar os itens");
    } finally {
      if (id === requestRef.current) setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsKey]);

  useEffect(() => { load(); }, [load]);

  const loadMore = useCallback(async () => {
    const page = Math.floor(items.length / PAGE_SIZE) + 1;
    const id = requestRef.current;
    setLoadingMore(true);
    try {
      const { data } = await api.get("/assets", { params: { ...params, limit: PAGE_SIZE, page } });
      if (id === requestRef.current) setItems((prev) => [...prev, ...data.assets.filter((a) => !prev.some((p) => p.id === a.id))]);
    } catch {
      setError("Erro ao carregar mais itens");
    } finally {
      setLoadingMore(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsKey, items.length]);

  // ── Navegação do catálogo ──
  const selectDept = (id) => setNav({ dept: id, cat: null, sub: null });
  const selectCat = (id) => setNav((n) => ({ dept: n.dept, cat: id, sub: null }));
  const selectSub = (id) => setNav((n) => ({ dept: n.dept, cat: n.cat, sub: id }));
  // Escolher uma subcategoria de qualquer lugar (filtro): o caminho até ela é preenchido
  const jumpToSub = (id) => {
    if (id == null) { selectSub(null); return; }
    const sub = catalog.subcategories.find((x) => x.id === id);
    const cat = catalog.categories.find((x) => x.id === sub?.categoryId);
    if (sub && cat) setNav({ dept: cat.departmentId, cat: cat.id, sub: sub.id });
  };

  // Itens em cada ramo (soma das subcategorias), com a busca/status/setor atuais
  const countOf = useCallback((level, id) => {
    const bySub = counts.bySubcategory ?? {};
    const subs = catalog.subcategories.filter((s) => {
      if (level === "sub") return s.id === id;
      const cat = catalog.categories.find((c) => c.id === s.categoryId);
      return level === "cat" ? s.categoryId === id : cat?.departmentId === id;
    });
    return subs.reduce((sum, s) => sum + (bySub[s.id] ?? 0), 0);
  }, [counts, catalog]);

  const current = {
    dept: catalog.departments.find((d) => d.id === nav.dept) ?? null,
    cat: catalog.categories.find((c) => c.id === nav.cat) ?? null,
    sub: catalog.subcategories.find((s) => s.id === nav.sub) ?? null,
  };

  return {
    catalog, nav, current, selectDept, selectCat, selectSub, jumpToSub, countOf,
    search, setSearch, setor, setSetor, status, setStatus,
    items, total, counts, loading, loadingMore, error, reload: load, loadMore, hasMore: items.length < total,
    paramsKey,
  };
}
