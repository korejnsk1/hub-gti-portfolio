import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle, Edit2, Package, Plus, Trash2, XCircle } from "lucide-react";
import { Spinner } from "../../../components/ui";
import { AddUnitModal, ConfirmDelete, EditItemModal } from "./ItemModals";
import MovementsCard from "./MovementsCard";
import { InfoCard, StockCard } from "./StockCards";
import UnitsCard from "./UnitsCard";
import useInventoryItem from "./useInventoryItem";

// Um item do estoque: cabeçalho fixo com as ações, os tombos e o histórico à esquerda e, à direita,
// a situação do estoque e os dados de cadastro.

export default function InventoryItemPage() {
  const { id } = useParams();
  const d = useInventoryItem(id);
  const [showAdd, setShowAdd] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [askDeleteItem, setAskDeleteItem] = useState(false);
  const [unitToDelete, setUnitToDelete] = useState(null);
  const { item } = d;

  if (d.loading) return <div className="min-h-screen bg-canvas dark:bg-gray-950"><div className="flex items-center justify-center py-24"><Spinner className="h-8 w-8" /></div></div>;
  if (!item) return null;

  const units = item.units || [];
  const fields = item.fields || [];
  const usesUnits = item.trackingMode === "UNITS";
  const counts = {
    disponivel: units.filter((u) => u.status === "DISPONIVEL").length,
    emUso: units.filter((u) => u.status === "EM_USO").length,
    inativo: units.filter((u) => u.status === "INATIVO").length,
  };
  const active = item.status === "ATIVO";
  const StatusIcon = active ? CheckCircle : XCircle;

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-gray-800 dark:bg-gray-900/95">
        <div className="mx-auto flex max-w-[81.25rem] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 md:px-6">
          <Link to="/painel/inventario" className="flex items-center gap-1.5 text-sm text-slate-500 transition hover:text-slate-800 dark:text-gray-400 dark:hover:text-gray-100"><ArrowLeft size={14} /> Estoque</Link>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400"><Package size={16} /></span>
          <h1 className="min-w-0 truncate text-base font-semibold text-slate-900 dark:text-gray-100">{item.name}</h1>
          <span className={`inline-flex items-center gap-1 text-xs font-medium ${active ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-gray-500"}`}><StatusIcon size={13} /> {active ? "Ativo" : "Inativo"}</span>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {usesUnits && <button type="button" onClick={() => setShowAdd(true)} className="btn-primary px-3 py-1.5 text-sm"><Plus size={14} /> Adicionar tombo</button>}
            <button type="button" onClick={() => setShowEdit(true)} className="btn-secondary px-3 py-1.5 text-sm"><Edit2 size={14} /> Editar</button>
            {d.isAdmin && (
              <button type="button" onClick={() => setAskDeleteItem(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3 py-1.5 text-sm font-medium text-red-600 transition hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-900/20"><Trash2 size={14} /> Excluir</button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[81.25rem] p-4 md:p-6">
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-w-0 space-y-4">
            {usesUnits && <UnitsCard units={units} fields={fields} counts={counts} onAdd={() => setShowAdd(true)} onSave={d.saveUnit} onAskDelete={setUnitToDelete} />}
            <MovementsCard itemId={item.id} />
          </div>
          <aside aria-label="Resumo do item" className="space-y-4">
            <StockCard item={item} counts={counts} />
            <InfoCard item={item} />
          </aside>
        </div>
      </main>

      {showAdd && <AddUnitModal itemId={item.id} fields={fields} onClose={() => setShowAdd(false)} onAdded={(u) => { setShowAdd(false); d.unitAdded(u); }} />}
      {showEdit && <EditItemModal item={item} onClose={() => setShowEdit(false)} onSaved={(u) => { setShowEdit(false); d.saved(u); }} categories={d.categories} assetSubcategories={d.assetSubcategories} />}
      {askDeleteItem && <ConfirmDelete title="Excluir item" message={`Excluir "${item.name}" permanentemente?`} onConfirm={d.deleteItem} onClose={() => setAskDeleteItem(false)} />}
      {unitToDelete && <ConfirmDelete title="Remover unidade" confirmLabel="Remover" message={`Remover ${unitToDelete.tombo ? `o tombo ${unitToDelete.tombo}` : "esta unidade"}?`} onConfirm={() => d.deleteUnit(unitToDelete.id)} onClose={() => setUnitToDelete(null)} />}
    </div>
  );
}
