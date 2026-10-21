import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";

// Dados da página de Setores: os departamentos, quem está em cada um e quem os chefia. O setor aberto
// no painel fica na URL (?setor=), para o link poder ser compartilhado e o Voltar do navegador fechar.

export const FILTERS = [
  { key: "ativos", label: "Ativos" },
  { key: "semChefe", label: "Sem chefe" },
  { key: "inativos", label: "Inativos" },
  { key: "todos", label: "Todos" },
];

const collator = new Intl.Collator("pt-BR");

export default function useDepartments() {
  const [params, setParams] = useSearchParams();
  const addToast = useToast();
  const selectedId = Number(params.get("setor")) || null;

  const [departments, setDepartments] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ativos");

  const select = useCallback((id) => {
    setParams((prev) => {
      const n = new URLSearchParams(prev);
      if (id) n.set("setor", String(id)); else n.delete("setor");
      return n;
    }, { replace: true });
  }, [setParams]);

  const load = useCallback(async () => {
    try {
      const [d, u] = await Promise.all([api.get("/departments/all"), api.get("/users")]);
      setDepartments(d.data);
      setUsers(u.data);
      setErr("");
    } catch (e) {
      setErr(e.response?.data?.error || "Não foi possível carregar os setores.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Pessoas e chefia de cada setor. A chefia confirmada vem de DepartmentChief (um chefe pode responder
  // por vários setores); "chefe declarado" é quem marcou ser chefe no cadastro e ainda é usuário comum.
  const enriched = useMemo(() => {
    const byDept = new Map();
    const chiefs = new Map();
    for (const u of users) {
      const id = u.department?.id;
      if (id) byDept.set(id, [...(byDept.get(id) ?? []), u]);
      for (const d of u.chiefDepartments ?? []) chiefs.set(d.id, [...(chiefs.get(d.id) ?? []), u]);
    }
    return departments.map((d) => {
      const people = (byDept.get(d.id) ?? []).slice().sort((a, b) => collator.compare(a.name, b.name));
      const chiefList = chiefs.get(d.id) ?? [];
      return {
        ...d,
        people,
        chiefs: chiefList,
        declared: chiefList.length ? [] : people.filter((u) => u.isChefe && u.role === "USER"),
        tickets: d._count?.tickets ?? 0,
        modules: d.sectors ?? [],
      };
    });
  }, [departments, users]);

  const counts = useMemo(() => ({
    ativos: enriched.filter((d) => d.active).length,
    semChefe: enriched.filter((d) => d.active && d.chiefs.length === 0).length,
    inativos: enriched.filter((d) => !d.active).length,
    todos: enriched.length,
  }), [enriched]);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched
      .filter((d) => (filter === "ativos" ? d.active : filter === "inativos" ? !d.active : filter === "semChefe" ? d.active && d.chiefs.length === 0 : true))
      .filter((d) => !q || d.name.toLowerCase().includes(q) || d.chiefs.some((c) => c.name.toLowerCase().includes(q)));
  }, [enriched, filter, search]);

  const selected = enriched.find((d) => d.id === selectedId) ?? null;

  async function run(fn, ok) {
    setErr("");
    try {
      const result = await fn();
      await load();
      if (ok) addToast({ message: ok, type: "success" });
      return result ?? true;
    } catch (e) {
      addToast({ message: e.response?.data?.error || "Não foi possível concluir a ação.", type: "error" });
      return false;
    }
  }

  const create = (name) => run(async () => (await api.post("/departments", { name })).data, `Setor ${name} criado.`);
  const rename = (d, name) => run(() => api.patch(`/departments/${d.id}`, { name }), "Setor renomeado.");
  const toggle = (d) => run(() => api.patch(`/departments/${d.id}`, { active: !d.active }), d.active ? `${d.name} desativado.` : `${d.name} reativado.`);
  const remove = async (d) => {
    const ok = await run(() => api.delete(`/departments/${d.id}`), `Setor ${d.name} excluído.`);
    if (ok) select(null);
    return ok;
  };

  return { loading, err, list, counts, filter, setFilter, search, setSearch, selected, select, create, rename, toggle, remove, total: enriched.length };
}
