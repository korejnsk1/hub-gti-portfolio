import { useEffect, useRef, useState } from "react";
import { Lock, Search, UserX, Users, X, KeyRound } from "lucide-react";
import { Alert, Spinner } from "../../components/ui";
import UserInfoModal from "../../components/UserInfoModal";
import Chip from "../../components/kit/Chip";
import EmptyState from "../../components/kit/EmptyState";
import Tabs from "../../components/kit/Tabs";
import { useAuth } from "../../context/AuthContext";
import useFlip from "../../lib/useFlip";
import { LoginBlocksList, ResetRequestsList } from "./AccessLists";
import { GROUPS } from "./constants";
import { AdminDialog, DeleteDialog, ResetResultDialog } from "./UserDialogs";
import UserCard from "./UserCard";
import UserDetailPanel from "./UserDetailPanel";
import useUsers from "./useUsers";

// Gestão de usuários: uma grade de cartões (foto, nome, função, setor) com o painel de detalhes ao
// lado. As telas de redefinição de senha e de IPs bloqueados vivem na mesma rota (?tab=…).

export default function UsersPage() {
  const { user: me } = useAuth();
  const u = useUsers();
  const [resetResult, setResetResult] = useState(null);
  const [adminAsk, setAdminAsk] = useState(null);
  const [deleteAsk, setDeleteAsk] = useState(null);
  const [infoId, setInfoId] = useState(null);
  const gridRef = useRef(null);
  // Abrir/fechar o painel ou filtrar reorganiza a grade: os cartões deslizam até o novo lugar
  useFlip(gridRef, `${u.selected ? 1 : 0}|${u.filterKey}`);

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
    if (data) setResetResult({ name: user.name, userId: user.id, telefone: data.telefone });
  }
  async function doResolve(id) {
    const data = await u.resolveRequest(id);
    if (data) setResetResult({ name: data.name, userId: data.userId, telefone: data.telefone, requestPhone: data.requestPhone });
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
                  className="field-input rounded-full py-1.5 pl-8 pr-8 text-sm"
                />
                {u.search && (
                  <button type="button" onClick={() => u.setSearch("")} aria-label="Limpar busca" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500"><X size={14} /></button>
                )}
              </div>
              <select aria-label="Filtrar por setor" value={u.deptFilter} onChange={(e) => u.setDeptFilter(e.target.value)} className="field-input w-auto max-w-[14rem] rounded-full py-1.5 text-sm">
                <option value="">Todos os setores</option>
                {u.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              {u.units.length > 0 && (
                <select aria-label="Filtrar por núcleo" value={u.unitFilter} onChange={(e) => u.setUnitFilter(e.target.value)} className="field-input w-auto max-w-[12rem] rounded-full py-1.5 text-sm">
                  <option value="">Todos os núcleos</option>
                  {u.units.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
                </select>
              )}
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
              <div className="flex flex-col items-start gap-4 lg:flex-row">
                <div className={`min-w-0 flex-1 ${u.selected ? "hidden w-full lg:block" : "w-full"}`}>
                  {u.list.length === 0 ? (
                    <EmptyState icon={u.tab === "inativos" ? UserX : Users} title="Nenhum usuário encontrado" description={u.search || u.deptFilter || u.unitFilter ? "Nenhum resultado com os filtros atuais." : "Não há ninguém nesta categoria."} />
                  ) : (
                    <div ref={gridRef} className="motion-stagger grid grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] gap-3">
                      {u.list.map((usr) => <UserCard key={usr.id} user={usr} selected={u.selected?.id === usr.id} onOpen={(id) => u.selectUser(u.selected?.id === id ? null : id)} />)}
                    </div>
                  )}
                </div>

                {u.selected && (
                  <UserDetailPanel
                    key={u.selected.id}
                    user={u.selected}
                    me={me}
                    units={u.units}
                    departments={u.departments}
                    onUpdate={u.update}
                    onGrantAdmin={() => setAdminAsk({ user: u.selected, action: "grant" })}
                    onRevokeAdmin={() => setAdminAsk({ user: u.selected, action: "revoke" })}
                    onResetPassword={() => doResetPassword(u.selected)}
                    onDelete={() => setDeleteAsk(u.selected)}
                    onClose={() => u.selectUser(null)}
                  />
                )}
              </div>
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
