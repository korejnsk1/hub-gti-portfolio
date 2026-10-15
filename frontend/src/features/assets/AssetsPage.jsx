import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Boxes, ChevronRight, Download, Layers, Monitor, Package, Plus, RefreshCw, Search, Store } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { Spinner } from "../../components/ui";
import EmptyState from "../../components/kit/EmptyState";
import FilterToolbar from "../../components/kit/FilterToolbar";
import SelectModeButton from "../selection/SelectModeButton";
import { SelectionScope } from "../selection/SelectionContext";
import AssetBulkBar from "./AssetBulkBar";
import ItemCard from "./ItemCard";
import LevelCard from "./LevelCard";
import NewAssetFlow from "./NewAssetFlow";
import { STATUS_LABEL, STATUS_ORDER } from "./constants";
import useAssets from "./useAssets";

// Parqueamento: o inventário de equipamentos. Mantém o modelo de sempre — cartões que levam de
// departamento a categoria e a subcategoria, e os itens em quadrados com foto —, agora com a barra
// de filtros padrão (busca, setor, status), contadores de itens em cada nível e paginação.

const grid = "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3";
const itemGrid = "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6";

function CardsSkeleton({ className, n = 6 }) {
  return (
    <div className={className} aria-busy="true">
      {[...Array(n)].map((_, i) => <div key={i} className="card h-24 animate-pulse bg-slate-100/60 dark:bg-gray-800/60" />)}
    </div>
  );
}

export default function AssetsPage() {
  const nav = useNavigate();
  const { user } = useAuth();
  const addToast = useToast();
  const isAdmin = user?.role === "ADMIN";
  const a = useAssets();
  const [showCreate, setShowCreate] = useState(false);
  const [backfilling, setBackfilling] = useState(false);

  const { dept, cat, sub } = a.current;
  const searching = !!(a.search.trim() || a.setor.trim() || a.status);
  const showItems = searching || !!a.nav.sub;
  const scopeName = (sub ?? cat ?? dept)?.name;

  const level = a.nav.cat ? "sub" : a.nav.dept ? "cat" : "dept";
  const levelCards = {
    dept: a.catalog.departments,
    cat: a.catalog.categories.filter((c) => c.departmentId === a.nav.dept),
    sub: a.catalog.subcategories.filter((s) => s.categoryId === a.nav.cat),
  }[level];
  const itens = (n) => `${n} ${n === 1 ? "item" : "itens"}`;

  function goBack() {
    if (a.nav.sub) a.selectSub(null);
    else if (a.nav.cat) a.selectCat(null);
    else if (a.nav.dept) a.selectDept(null);
  }
  function clearFilters() { a.setSearch(""); a.setSetor(""); a.setStatus(""); }

  async function handleBackfill() {
    setBackfilling(true);
    try {
      const { data } = await api.post("/assets/backfill-from-tickets");
      const parts = [];
      if (data.created > 0) parts.push(`${data.created} item${data.created === 1 ? "" : "s"} importado${data.created === 1 ? "" : "s"}`);
      if (data.repaired > 0) parts.push(`${data.repaired} item${data.repaired === 1 ? "" : "s"} recategorizado${data.repaired === 1 ? "" : "s"}`);
      addToast({
        message: parts.length > 0 ? `${parts.join(" · ")} de chamados concluídos.` : "Nenhum item novo ou pendente de recategorização em chamados concluídos.",
        type: "success",
      });
      a.reload();
    } catch (ex) {
      addToast({ message: ex.response?.data?.error || "Erro ao importar itens de chamados", type: "error" });
    } finally { setBackfilling(false); }
  }

  function handleCreated(result) {
    setShowCreate(false);
    if (result?.count) {
      addToast({ message: `${result.count} itens cadastrados com sucesso.`, type: "success" });
      a.reload();
      return;
    }
    nav(`/painel/ativos/${result.id}`);
  }

  const statusChips = STATUS_ORDER.map((s) => ({
    key: s, label: STATUS_LABEL[s], active: a.status === s, count: a.counts.byStatus?.[s],
    onClick: () => a.setStatus(a.status === s ? "" : s),
  }));

  const iconBtn = "rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-brand-600 disabled:opacity-50 dark:text-gray-400 dark:hover:bg-gray-800";
  const toolbarRight = (
    <>
      {isAdmin && showItems && <SelectModeButton />}
      <button type="button" onClick={a.reload} title="Atualizar" aria-label="Atualizar" className={iconBtn}><RefreshCw size={15} className={a.loading ? "animate-spin" : ""} /></button>
      {isAdmin && (
        <button
          type="button"
          onClick={handleBackfill}
          disabled={backfilling}
          title="Cria registros de Parqueamento para itens de estoque já entregues em chamados concluídos que ainda não aparecem aqui"
          aria-label="Importar de chamados"
          className={iconBtn}
        >
          {backfilling ? <Spinner className="h-4 w-4" /> : <Download size={15} />}
        </button>
      )}
    </>
  );

  const filtersContent = (
    <div className="space-y-3">
      <div>
        <label className="field-label" htmlFor="asset-setor-filter">Setor</label>
        <input id="asset-setor-filter" type="text" value={a.setor} onChange={(e) => a.setSetor(e.target.value)} placeholder="Parte do nome do setor" className="field-input py-1.5 text-sm" />
      </div>
      <div>
        <label className="field-label" htmlFor="asset-sub-filter">Subcategoria</label>
        <select
          id="asset-sub-filter"
          className="field-input py-1.5 text-sm"
          value={a.nav.sub ?? ""}
          onChange={(e) => a.jumpToSub(e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">{a.nav.dept ? "Todas as subcategorias daqui" : "Todas as subcategorias"}</option>
          {a.catalog.subcategories
            .filter((s) => (a.nav.cat ? s.categoryId === a.nav.cat : a.nav.dept ? a.catalog.categories.find((c) => c.id === s.categoryId)?.departmentId === a.nav.dept : true))
            .map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
    </div>
  );
  const activeSummary = a.setor.trim() ? [{ key: "setor", label: `Setor: ${a.setor.trim()}`, onClear: () => a.setSetor("") }] : [];

  return (
    <SelectionScope enabled={isAdmin} clearKey={a.paramsKey}>
      <div className="min-h-screen bg-canvas dark:bg-gray-950">
        <main className="space-y-5 p-4 md:p-6">
          {/* Cabeçalho + caminho no catálogo */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {a.nav.dept && (
                <button type="button" onClick={goBack} title="Voltar" aria-label="Voltar um nível" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100">
                  <ArrowLeft size={16} />
                </button>
              )}
              <Store size={20} className="text-brand-600" />
              <div>
                <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Parqueamento</h1>
                <nav aria-label="Caminho no catálogo" className="flex items-center gap-1 text-xs text-slate-500 dark:text-gray-400">
                  <button type="button" onClick={() => a.selectDept(null)} className={!dept ? "font-semibold text-slate-700 dark:text-gray-200" : "hover:underline"}>Catálogo</button>
                  {dept && (<><ChevronRight size={12} /><button type="button" onClick={() => a.selectDept(dept.id)} className={!cat ? "font-semibold text-slate-700 dark:text-gray-200" : "hover:underline"}>{dept.name}</button></>)}
                  {cat && (<><ChevronRight size={12} /><button type="button" onClick={() => a.selectCat(cat.id)} className={!sub ? "font-semibold text-slate-700 dark:text-gray-200" : "hover:underline"}>{cat.name}</button></>)}
                  {sub && (<><ChevronRight size={12} /><span className="font-semibold text-slate-700 dark:text-gray-200">{sub.name}</span></>)}
                </nav>
                {searching && (
                  <p className="text-xs text-slate-500 dark:text-gray-400">
                    {a.search.trim() ? `Resultados para "${a.search.trim()}"` : "Resultados filtrados"}{scopeName ? ` em ${scopeName}` : ""} ({a.total})
                  </p>
                )}
              </div>
            </div>
            <button type="button" onClick={() => setShowCreate(true)} disabled={!a.catalog.loaded || a.catalog.subcategories.length === 0} className="btn-primary px-3.5 py-2 text-sm disabled:opacity-50">
              <Plus size={15} /> Novo item
            </button>
          </div>

          <FilterToolbar
            search={a.search}
            onSearch={a.setSearch}
            searchPlaceholder={`Buscar ${scopeName ? `em ${scopeName}` : "qualquer item"} por tombo, hostname, setor ou responsável`}
            avatars={[]}
            techFilter=""
            onTechFilter={() => {}}
            quickChips={statusChips}
            filtersContent={filtersContent}
            filtersCount={activeSummary.length}
            activeSummary={activeSummary}
            right={toolbarRight}
          />

          {a.error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
              <AlertTriangle size={15} /> {a.error}
            </div>
          )}

          {/* Cartões dos níveis do catálogo */}
          {!showItems && (!a.catalog.loaded ? <CardsSkeleton className={grid} /> : levelCards.length === 0 ? (
            <EmptyState
              icon={Store}
              title={level === "sub" ? "Nenhuma subcategoria cadastrada" : level === "cat" ? "Nenhuma categoria cadastrada" : "Nenhum departamento cadastrado"}
              action={isAdmin && <Link to="/painel/admin/catalogo-ativos" className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Configurar catálogo de ativos</Link>}
            />
          ) : (
            <div className={`${grid} motion-stagger`}>
              {level === "dept" && levelCards.map((d) => (
                <LevelCard key={d.id} icon={Boxes} item={d} countLabel={`${d.categoryCount ?? 0} categoria(s) · ${itens(a.countOf("dept", d.id))}`} onClick={() => a.selectDept(d.id)} />
              ))}
              {level === "cat" && levelCards.map((c) => (
                <LevelCard key={c.id} icon={Layers} item={c} countLabel={`${c.subcategoryCount ?? 0} subcategoria(s) · ${itens(a.countOf("cat", c.id))}`} onClick={() => a.selectCat(c.id)} />
              ))}
              {level === "sub" && levelCards.map((s) => (
                <LevelCard key={s.id} icon={Package} item={s} countLabel={itens(a.countOf("sub", s.id))} onClick={() => a.selectSub(s.id)} />
              ))}
            </div>
          ))}

          {/* Itens (dentro de uma subcategoria ou como resultado de busca/filtro) */}
          {showItems && a.loading && a.items.length === 0 && <CardsSkeleton className={itemGrid} n={10} />}

          {showItems && !a.loading && a.items.length === 0 && !a.error && (
            <EmptyState
              icon={searching ? Search : Monitor}
              title={searching ? "Nenhum item encontrado para esta busca" : "Nenhum item cadastrado nesta subcategoria"}
              action={searching
                ? <button type="button" onClick={clearFilters} className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Limpar filtros</button>
                : <button type="button" onClick={() => setShowCreate(true)} className="btn-primary px-4 py-2 text-sm"><Plus size={14} /> Cadastrar primeiro item</button>}
            />
          )}

          {showItems && a.items.length > 0 && (
            <div className={a.loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
              <div className={`${itemGrid} motion-stagger`}>
                {a.items.map((asset) => <ItemCard key={asset.id} asset={asset} showCatalog={searching && !a.nav.sub} />)}
              </div>
              <div className="flex flex-col items-center gap-1 pt-5">
                <p className="text-xs text-slate-400 dark:text-gray-500">Mostrando {a.items.length} de {a.total}</p>
                {a.hasMore && (
                  <button type="button" onClick={a.loadMore} disabled={a.loadingMore} className="btn-secondary px-4 py-2 text-sm disabled:opacity-60">
                    {a.loadingMore ? <Spinner className="h-4 w-4" /> : null} Carregar mais
                  </button>
                )}
              </div>
            </div>
          )}
        </main>

        {isAdmin && showItems && <AssetBulkBar assets={a.items} onReload={a.reload} />}

        {showCreate && (
          <NewAssetFlow catalog={a.catalog} preselected={sub} onClose={() => setShowCreate(false)} onCreate={handleCreated} />
        )}
      </div>
    </SelectionScope>
  );
}
