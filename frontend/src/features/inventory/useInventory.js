import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import { availableOf } from "./constants";

// Dados da tela de Estoque: itens (com busca, categoria, núcleo e situação), categorias já usadas e
// subcategorias do Parqueamento (para o cadastro). A lista é recarregada ao voltar para a aba.

const LIMIT = 200;

export default function useInventory() {
  const addToast = useToast();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [category, setCategory] = useState("");
  const [nucleo, setNucleo] = useState("");
  const [status, setStatus] = useState("ATIVO");
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  const [categories, setCategories] = useState([]);
  const [assetSubcategories, setAssetSubcategories] = useState([]);

  // Busca só depois de uma pausa na digitação
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: String(LIMIT) });
      if (debounced) params.set("search", debounced);
      if (category) params.set("category", category);
      if (nucleo) params.set("nucleo", nucleo);
      if (status) params.set("status", status);
      const res = await api.get(`/inventory?${params}`);
      setItems(res.data.items);
      setTotal(res.data.total);
    } catch {
      addToast({ message: "Erro ao carregar inventário", type: "error" });
    } finally {
      setLoading(false);
    }
  }, [debounced, category, nucleo, status]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);

  useEffect(() => {
    api.get("/inventory/categories").then((r) => setCategories(r.data)).catch(() => {});
    api.get("/asset-subcategories").then((r) => setAssetSubcategories(r.data)).catch(() => {});
  }, []);

  const empty = useMemo(() => items.filter((i) => i.status === "ATIVO" && availableOf(i) === 0), [items]);
  const stats = useMemo(() => ({
    zerados: empty.length,
    emUso: items.reduce((acc, i) => acc + (i.emUso ?? 0), 0),
    categorias: new Set(items.map((i) => i.category).filter(Boolean)).size,
  }), [items, empty]);
  const visible = onlyEmpty ? empty : items;

  function created(item) {
    addToast({ message: "Item criado! Agora adicione os tombos/SNs na página do item.", type: "success" });
    load();
    if (item.category && !categories.includes(item.category)) setCategories((c) => [...c, item.category].sort());
  }

  return {
    items, visible, total, loading, limit: LIMIT, stats,
    search, setSearch, category, setCategory, nucleo, setNucleo, status, setStatus, onlyEmpty, setOnlyEmpty,
    categories, assetSubcategories, created, reload: load,
  };
}
