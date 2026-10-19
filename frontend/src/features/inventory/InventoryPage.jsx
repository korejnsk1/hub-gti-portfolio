import { useState } from "react";
import { AlertTriangle, Package, Plus } from "lucide-react";
import { Spinner } from "../../components/ui";
import EmptyState from "../../components/kit/EmptyState";
import FilterToolbar from "../../components/kit/FilterToolbar";
import CreateItemModal from "./CreateItemModal";
import ItemCard from "./ItemCard";
import { NUCLEO_LABEL, STATUS_OPTIONS } from "./constants";
import useInventory from "./useInventory";

// Estoque: os itens em cartões, com o que há disponível em destaque. Busca, situação (ativos,
// inativos, todos) e "sem estoque" ficam na barra; categoria e núcleo, em "Filtros".

function Stat({ label, value, tone }) {
  return (
    <div className="card px-4 py-3">
      <p className="text-xs text-slate-500 dark:text-gray-400">{label}</p>
      <p className={`mt-0.5 text-xl font-bold tabular-nums ${tone || "text-slate-800 dark:text-gray-100"}`}>{value}</p>
    </div>
  );
}

export default function InventoryPage() {
  const inv = useInventory();
  const [showCreate, setShowCreate] = useState(false);

  const filtersCount = (inv.category ? 1 : 0) + (inv.nucleo ? 1 : 0);
  const quickChips = [
    ...STATUS_OPTIONS.map((s) => ({ key: `s-${s.key || "all"}`, label: s.label, active: inv.status === s.key, onClick: () => inv.setStatus(s.key) })),
    { key: "empty", label: "Sem estoque", icon: AlertTriangle, active: inv.onlyEmpty, count: inv.stats.zerados, onClick: () => inv.setOnlyEmpty(!inv.onlyEmpty), title: "Só os itens ativos que acabaram" },
  ];
  const activeSummary = [
    inv.category && { key: "cat", label: `Categoria: ${inv.category}`, onClear: () => inv.setCategory("") },
    inv.nucleo && { key: "nuc", label: `Núcleo: ${NUCLEO_LABEL[inv.nucleo]}`, onClear: () => inv.setNucleo("") },
  ].filter(Boolean);

  const filtersContent = (
    <div className="space-y-3">
      <div>
        <label htmlFor="inv-cat" className="field-label">Categoria</label>
        <select id="inv-cat" className="field-input py-1.5 text-sm" value={inv.category} onChange={(e) => inv.setCategory(e.target.value)}>
          <option value="">Todas</option>
          {inv.categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="inv-nuc" className="field-label">Núcleo</label>
        <select id="inv-nuc" className="field-input py-1.5 text-sm" value={inv.nucleo} onChange={(e) => inv.setNucleo(e.target.value)}>
          <option value="">Todos</option>
          {["NMT", "NIR", "NSS", "NONE"].map((n) => <option key={n} value={n}>{NUCLEO_LABEL[n]}</option>)}
        </select>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Package size={20} className="text-brand-600" />
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Estoque</h1>
              <p className="text-xs text-slate-500 dark:text-gray-400">{inv.total} {inv.total === 1 ? "item cadastrado" : "itens cadastrados"}</p>
            </div>
          </div>
          <button type="button" onClick={() => setShowCreate(true)} className="btn-primary px-3.5 py-2 text-sm"><Plus size={15} /> Novo item</button>
        </div>

        {!inv.loading && inv.items.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Exibindo agora" value={inv.items.length} />
            <Stat label="Sem estoque" value={inv.stats.zerados} tone={inv.stats.zerados > 0 ? "text-red-600 dark:text-red-400" : undefined} />
            <Stat label="Em uso" value={inv.stats.emUso} />
            <Stat label="Categorias" value={inv.stats.categorias} />
          </div>
        )}

        <FilterToolbar
          search={inv.search}
          onSearch={inv.setSearch}
          searchPlaceholder="Buscar por nome, categoria ou tombo"
          avatars={[]}
          techFilter=""
          onTechFilter={() => {}}
          quickChips={quickChips}
          filtersContent={filtersContent}
          filtersCount={filtersCount}
          activeSummary={activeSummary}
        />

        {inv.loading ? (
          <div className="flex items-center justify-center py-16"><Spinner className="h-8 w-8" /></div>
        ) : inv.visible.length === 0 ? (
          <EmptyState
            icon={Package}
            title={inv.onlyEmpty ? "Nenhum item sem estoque" : "Nenhum item encontrado"}
            description={inv.search || filtersCount > 0 ? "Tente outra busca ou limpe os filtros." : undefined}
            action={!inv.onlyEmpty && <button type="button" onClick={() => setShowCreate(true)} className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Cadastrar primeiro item</button>}
          />
        ) : (
          <>
            <div className="motion-stagger grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
              {inv.visible.map((item) => <ItemCard key={item.id} item={item} />)}
            </div>
            {inv.total > inv.items.length && !inv.onlyEmpty && (
              <p className="text-center text-xs text-slate-400 dark:text-gray-500">Mostrando {inv.items.length} de {inv.total} itens — use a busca ou os filtros para encontrar os outros.</p>
            )}
          </>
        )}
      </main>

      {showCreate && (
        <CreateItemModal
          onClose={() => setShowCreate(false)}
          onCreate={(item) => { setShowCreate(false); inv.created(item); }}
          categories={inv.categories}
          assetSubcategories={inv.assetSubcategories}
        />
      )}
    </div>
  );
}
