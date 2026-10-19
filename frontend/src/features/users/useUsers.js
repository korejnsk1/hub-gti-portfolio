import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";

// Dados e estado da página de Usuários: a lista, os filtros, as redefinições de senha e os
// bloqueios de IP. A aba (?tab=) e o usuário aberto (?user=) ficam na URL — a lista e as telas de
// redefinição/bloqueio vivem na mesma rota, e o link da barra lateral precisa trocar a aba.

export default function useUsers() {
  const [params, setParams] = useSearchParams();
  const addToast = useToast();
  const tab = params.get("tab") || "all";
  const selectedId = Number(params.get("user")) || null;

  const [users, setUsers] = useState([]);
  const [units, setUnits] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [resetRequests, setResetRequests] = useState([]);
  const [loginBlocks, setLoginBlocks] = useState([]);
  const [whatsappEnabled, setWhatsappEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [resolvingId, setResolvingId] = useState(null);
  const [releasingId, setReleasingId] = useState(null);
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [unitFilter, setUnitFilter] = useState("");

  const setTab = useCallback((next) => {
    setParams(next === "all" ? {} : { tab: next }, { replace: true });
  }, [setParams]);
  const selectUser = useCallback((id) => {
    setParams((prev) => {
      const n = new URLSearchParams(prev);
      if (id) n.set("user", String(id)); else n.delete("user");
      return n;
    }, { replace: true });
  }, [setParams]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/users");
      setUsers(data);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao carregar usuários");
    } finally {
      setLoading(false);
    }
  }, []);
  const loadResetRequests = useCallback(async () => {
    try { setResetRequests((await api.get("/password-reset-requests")).data); } catch { /* mantém */ }
  }, []);
  const loadLoginBlocks = useCallback(async () => {
    try { setLoginBlocks((await api.get("/admin/login-blocks")).data); } catch { /* mantém */ }
  }, []);

  useEffect(() => {
    load();
    api.get("/config").then((r) => setWhatsappEnabled(!!r.data.whatsappEnabled)).catch(() => {});
    api.get("/units").then((r) => setUnits(r.data)).catch(() => {});
    api.get("/departments").then((r) => setDepartments(r.data)).catch(() => {});
    loadResetRequests();
    loadLoginBlocks();
  }, []);

  // Bloqueios expiram sozinhos em minutos: com a aba aberta, a lista se atualiza
  useEffect(() => {
    if (tab !== "bloqueios") return undefined;
    loadLoginBlocks();
    const t = setInterval(loadLoginBlocks, 30000);
    return () => clearInterval(t);
  }, [tab]);

  // ── Ações ──
  const update = useCallback(async (id, patch) => {
    setErr("");
    try {
      const { data } = await api.patch(`/users/${id}`, patch);
      setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, ...data } : u)));
      return true;
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao atualizar");
      return false;
    }
  }, []);

  const remove = useCallback(async (id) => {
    setErr("");
    try {
      await api.delete(`/users/${id}`);
      setUsers((prev) => prev.filter((u) => u.id !== id));
      return true;
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao excluir usuário");
      return false;
    }
  }, []);

  // Devolve o que o servidor respondeu (userId e telefone do cadastro, para o aviso por WhatsApp)
  const resetPassword = useCallback(async (id) => {
    setErr("");
    try { return (await api.post(`/users/${id}/reset-password`)).data; } catch (e) { setErr(e.response?.data?.error || "Erro ao resetar senha"); return null; }
  }, []);

  const resolveRequest = useCallback(async (id) => {
    setResolvingId(id);
    try {
      const { data } = await api.post(`/password-reset-requests/${id}/resolve`);
      loadResetRequests();
      return data;
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao resolver solicitação");
      return null;
    } finally { setResolvingId(null); }
  }, [loadResetRequests]);

  const releaseBlock = useCallback(async (block) => {
    setReleasingId(block.id);
    try {
      await api.post(`/admin/login-blocks/${block.id}/release`);
      addToast({ type: "success", message: `IP ${block.ip} desbloqueado.` });
    } catch (e) {
      addToast({ type: "error", message: e.response?.data?.error || "Erro ao desbloquear" });
    } finally {
      setReleasingId(null);
      loadLoginBlocks();
    }
  }, [addToast, loadLoginBlocks]);

  // ── Grupos e filtros ──
  const groups = useMemo(() => {
    const active = users.filter((u) => u.active);
    return {
      all: active,
      usuarios: active.filter((u) => u.role === "USER"),
      tecnicos: active.filter((u) => u.role === "TECHNICIAN" && (u.sector ?? "GTI") === "GTI"),
      setores: active.filter((u) => u.role === "TECHNICIAN" && (u.sector ?? "GTI") !== "GTI"),
      chefes: active.filter((u) => u.role === "CHEFE_SETOR" || u.isChefe),
      admins: active.filter((u) => u.role === "ADMIN"),
      inativos: users.filter((u) => !u.active),
    };
  }, [users]);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (groups[tab] ?? groups.all)
      .filter((u) => !q || [u.name, u.email, u.matricula].some((v) => String(v ?? "").toLowerCase().includes(q)))
      .filter((u) => !deptFilter || u.department?.id === Number(deptFilter))
      .filter((u) => !unitFilter || u.unit?.id === Number(unitFilter));
  }, [groups, tab, search, deptFilter, unitFilter]);

  const selected = selectedId ? users.find((u) => u.id === selectedId) ?? null : null;
  const filterKey = `${tab}|${search}|${deptFilter}|${unitFilter}`;

  return {
    tab, setTab, selected, selectUser,
    users, units, departments, resetRequests, loginBlocks, whatsappEnabled, loading, err, setErr, resolvingId, releasingId,
    groups, list, filterKey,
    search, setSearch, deptFilter, setDeptFilter, unitFilter, setUnitFilter,
    reload: load, update, remove, resetPassword, resolveRequest, releaseBlock, loadLoginBlocks, loadResetRequests,
  };
}
