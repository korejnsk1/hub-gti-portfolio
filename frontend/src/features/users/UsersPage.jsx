import { useEffect, useMemo, useState } from "react";
import { Lock, Search, UserX, Users, X, KeyRound } from "lucide-react";
import { Alert, Spinner } from "../../components/ui";
import UserInfoModal from "../../components/UserInfoModal";
import Chip from "../../components/kit/Chip";
import EmptyState from "../../components/kit/EmptyState";
import GroupSection from "../../components/kit/GroupSection";
import Segmented from "../../components/kit/Segmented";
import Tabs from "../../components/kit/Tabs";
import { useAuth } from "../../context/AuthContext";
import { LoginBlocksList, ResetRequestsList } from "./AccessLists";
import { GROUPS, ROLE_LABEL } from "./constants";
import { AdminDialog, DeleteDialog, ResetResultDialog } from "./UserDialogs";
import UserDetailPanel from "./UserDetailPanel";
import UserRow from "./UserRow";
import useUsers from "./useUsers";

// Gestão de usuários: lista agrupada (por setor, por função ou sem grupos) em que cada linha abre os
// detalhes e as ações ali mesmo. As telas de redefinição de senha e de IPs bloqueados vivem na mesma
// rota (?tab=…).

const GROUP_BY = [{ key: "setor", label: "Setor" }, { key: "funcao", label: "Função" }, { key: "nenhum", label: "Sem grupos" }];
const GROUP_KEY = "usuarios_agrupar";
const collator = new Intl.Collator("pt-BR");
const roleGroup = (u) => (u.role === "TECHNICIAN" && u.sector && u.sector !== "GTI" ? `Equipe ${u.sector}` : u.role === "TECHNICIAN" ? "Técnico GTI" : ROLE_LABEL[u.role] ?? u.role);
const ROLE_ORDER = ["Admin", "Técnico GTI", "Chefe de Setor", "Usuário"];

function groupUsers(list, by) {
  if (by === "nenhum") return [{ key: "_", title: null, items: list }];
  const map = new Map();
  for (const u of list) {
    const key = by === "setor" ? u.department?.name ?? "Sem setor" : roleGroup(u);
    map.set(key, [...(map.get(key) ?? []), u]);
  }
  const rank = (k) => (by === "setor" ? (k === "Sem setor" ? 1 : 0) : ROLE_ORDER.includes(k) ? ROLE_ORDER.indexOf(k) : 1.5);
  return [...map.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || collator.compare(a, b))
    .map(([key, items]) => ({ key, title: key, items }));
}

function storedGroup() {
  try { return GROUP_BY.some((g) => g.key === localStorage.getItem(GROUP_KEY)) ? localStorage.getItem(GROUP_KEY) : "setor"; } catch { return "setor"; }
}

export default function UsersPage() {
  const { user: me } = useAuth();
  const u = useUsers();
  const [resetResult, setResetResult] = useState(null);
  const [adminAsk, setAdminAsk] = useState(null);
  const [deleteAsk, setDeleteAsk] = useState(null);
  const [infoId, setInfoId] = useState(null);
  const [groupBy, setGroupByState] = useState(storedGroup);
  const [collapsed, setCollapsed] = useState(() => new Set());
  const setGroupBy = (key) => {
    setGroupByState(key);
    setCollapsed(new Set());
    try { localStorage.setItem(GROUP_KEY, key); } catch { /* sem armazenamento: só não lembra */ }
  };
  const groups = useMemo(() => groupUsers(u.list, groupBy), [u.list, groupBy]);
  // Com busca, todos os grupos abrem (o resultado não pode ficar escondido num grupo recolhido)
  const isCollapsed = (key) => !u.search.trim() && collapsed.has(key);
  const toggleGroup = (key) => setCollapsed((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  // Aberto pela URL (?user=) ou por outra tela: a linha vem para a vista
  useEffect(() => {
    if (!u.selected) return;
    const el = document.querySelector(`[data-user-id="${u.selected.id}"]`);
    el?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [u.selected?.id]);

  // Esc fecha o painel de detalhes (se não houver janela aberta)
  useEffect(() => {
    if (!u.selected || resetResult || adminAsk || deleteAsk) return undefined;
    const onKey = (e) => {
      const el = e.target;
      if (e.key === "Escape" && !["INPUT", "TEXTAREA", "SELECT"].includes(el?.tagName)) u.selectUser(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [u.selected, u.selectUser, resetResult, adminAsk, deleteAsk]);

  const tabs = GROUPS.map((g) => ({
    key: g.key,
    label: <>{g.label} <span className="text-xs font-normal text-slate-400 dark:text-gray-500">{u.groups[g.key].length}</span></>,
  }));

  async function doResetPassword(user) {
    const data = await u.resetPassword(user.id);
    if (data) setResetResult({ name: user.name, userId: user.id, telefone: data.telefone, tempPassword: data.tempPassword, expiresAt: data.expiresAt });
  }
  async function doResolve(id) {
    const data = await u.resolveRequest(id);
    if (data) setResetResult({ name: data.name, userId: data.userId, telefone: data.telefone, requestPhone: data.requestPhone, tempPassword: data.tempPassword, expiresAt: data.expiresAt });
  }

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-4 p-4 md:p-6">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Gestão de usuários</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Gerencie perfis, atribua funções e redefina senhas</p>
        </div>

        <Alert message={u.err} />

        {u.tab === "resets" ? (
          <ResetRequestsList requests={u.resetRequests} resolvingId={u.resolvingId} onResolve={doResolve} onBack={() => u.setTab("all")} />
        ) : u.tab === "bloqueios" ? (
          <LoginBlocksList blocks={u.loginBlocks} releasingId={u.releasingId} onRelease={u.releaseBlock} onRefresh={u.loadLoginBlocks} onOpenUser={setInfoId} onBack={() => u.setTab("all")} />
        ) : (
          <>
            <Tabs items={tabs} value={u.tab} onChange={u.setTab} />

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full min-w-[200px] sm:w-72">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
                <input
                  type="text"
                  value={u.search}
                  onChange={(e) => u.setSearch(e.target.value)}
                  placeholder="Buscar por nome, e-mail ou matrícula"
                  aria-label="Buscar usuários"
                  className="field-input field-sm rounded-full pl-8 pr-8 text-sm"
                />
                {u.search && (
                  <button type="button" onClick={() => u.setSearch("")} aria-label="Limpar busca" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500"><X size={14} /></button>
                )}
              </div>
              <select aria-label="Filtrar por setor" value={u.deptFilter} onChange={(e) => u.setDeptFilter(e.target.value)} className="field-input field-sm w-auto max-w-[14rem] rounded-full text-sm">
                <option value="">Todos os setores</option>
                {u.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              {u.units.length > 0 && (
                <select aria-label="Filtrar por núcleo" value={u.unitFilter} onChange={(e) => u.setUnitFilter(e.target.value)} className="field-input field-sm w-auto max-w-[12rem] rounded-full text-sm">
                  <option value="">Todos os núcleos</option>
                  {u.units.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
                </select>
              )}
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-slate-500 dark:text-gray-400">Agrupar por</span>
                <Segmented options={GROUP_BY} value={groupBy} onChange={setGroupBy} />
              </div>
              <span className="text-xs text-slate-400 dark:text-gray-500" aria-live="polite">
                {u.list.length} {u.list.length === 1 ? "pessoa" : "pessoas"}
              </span>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                {u.resetRequests.length > 0 && <Chip icon={KeyRound} count={u.resetRequests.length} onClick={() => u.setTab("resets")}>Redefinições</Chip>}
                {u.loginBlocks.length > 0 && <Chip icon={Lock} count={u.loginBlocks.length} onClick={() => u.setTab("bloqueios")}>Bloqueios</Chip>}
              </div>
            </div>

            {u.loading ? (
              <div className="flex items-center justify-center py-16"><Spinner className="h-8 w-8" /></div>
            ) : (
              u.list.length === 0 ? (
                <EmptyState icon={u.tab === "inativos" ? UserX : Users} title="Nenhum usuário encontrado" description={u.search || u.deptFilter || u.unitFilter ? "Nenhum resultado com os filtros atuais." : "Não há ninguém nesta categoria."} />
              ) : (
                <div className="space-y-4">
                  {groups.map((g) => (
                    <GroupSection key={g.key} title={g.title} count={g.items.length} collapsed={isCollapsed(g.key)} onToggle={() => toggleGroup(g.key)}>
                      {g.items.map((usr) => (
                        <UserRow key={usr.id} user={usr} showDept={groupBy !== "setor"} expanded={u.selected?.id === usr.id} onToggle={(id) => u.selectUser(u.selected?.id === id ? null : id)}>
                          <UserDetailPanel
                            inline
                            user={usr}
                            me={me}
                            units={u.units}
                            departments={u.departments}
                            onUpdate={u.update}
                            onGrantAdmin={() => setAdminAsk({ user: usr, action: "grant" })}
                            onRevokeAdmin={() => setAdminAsk({ user: usr, action: "revoke" })}
                            onResetPassword={() => doResetPassword(usr)}
                            onDelete={() => setDeleteAsk(usr)}
                            onClose={() => u.selectUser(null)}
                          />
                        </UserRow>
                      ))}
                    </GroupSection>
                  ))}
                </div>
              )
            )}
          </>
        )}
      </main>

      {infoId && <UserInfoModal userId={infoId} onClose={() => setInfoId(null)} />}
      {resetResult && <ResetResultDialog result={resetResult} whatsappEnabled={u.whatsappEnabled} onClose={() => setResetResult(null)} />}
      {adminAsk && (
        <AdminDialog
          user={adminAsk.user}
          action={adminAsk.action}
          onClose={() => setAdminAsk(null)}
          onConfirm={() => { u.update(adminAsk.user.id, { role: adminAsk.action === "grant" ? "ADMIN" : "TECHNICIAN" }); setAdminAsk(null); }}
        />
      )}
      {deleteAsk && (
        <DeleteDialog
          user={deleteAsk}
          onClose={() => setDeleteAsk(null)}
          onConfirm={async () => { const id = deleteAsk.id; setDeleteAsk(null); if (await u.remove(id)) u.selectUser(null); }}
        />
      )}
    </div>
  );
}
