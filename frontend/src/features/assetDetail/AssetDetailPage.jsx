import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, X } from "lucide-react";
import { Spinner } from "../../components/ui";
import AllocateModal from "./AllocateModal";
import AssetHeader from "./AssetHeader";
import CreateOsModal from "./CreateOsModal";
import DeleteModal from "./DeleteModal";
import Lightbox from "./Lightbox";
import LinkInventoryModal from "./LinkInventoryModal";
import { HistoryCard, LocationCard, PhotoCard, SpecsCard, WorkOrdersCard } from "./MainCards";
import { AllocationCard, InfoCard, OriginCard } from "./SideCards";
import useAssetDetail from "./useAssetDetail";

// Detalhe de um ativo do Parqueamento: cabeçalho fixo com o caminho no catálogo e as ações; foto,
// especificações, localização, OS e histórico à esquerda; origem e alocação à direita.

export default function AssetDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const d = useAssetDetail(id);
  const { asset } = d;
  const [showAlloc, setShowAlloc] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [showLink, setShowLink] = useState(false);
  const [showOs, setShowOs] = useState(false);
  const [lightbox, setLightbox] = useState(null);

  if (d.loadErr) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-canvas dark:bg-gray-950">
        <AlertTriangle size={32} className="text-red-400" />
        <p className="text-slate-600 dark:text-gray-400">Não foi possível carregar o ativo.</p>
        <button type="button" onClick={d.load} className="btn-secondary px-4 py-2 text-sm">Tentar novamente</button>
      </div>
    );
  }
  if (!asset) return <div className="flex min-h-screen items-center justify-center bg-canvas dark:bg-gray-950"><Spinner className="h-8 w-8" /></div>;

  const currentAlloc = asset.allocations.find((a) => !a.endedAt);
  const history = asset.allocations.filter((a) => a.endedAt);

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <AssetHeader
        asset={asset}
        canCreateOs={d.types.length > 0}
        editing={d.edit.editing}
        isAdmin={d.isAdmin}
        on={{ allocate: () => setShowAlloc(true), createOs: () => setShowOs(true), edit: d.edit.start, remove: () => setShowDelete(true) }}
      />

      <main className="mx-auto max-w-[81.25rem] space-y-4 p-4 md:p-6">
        {d.err && (
          <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
            <AlertTriangle size={15} className="shrink-0" /> <span className="flex-1">{d.err}</span>
            <button type="button" onClick={() => d.setErr("")} aria-label="Fechar aviso"><X size={14} /></button>
          </div>
        )}

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-w-0 space-y-4">
            <PhotoCard asset={asset} busy={d.photoBusy} onUpload={d.uploadPhoto} onRemove={d.removePhoto} onOpen={setLightbox} />
            <SpecsCard asset={asset} edit={d.edit} err={d.err} onOpenImage={setLightbox} />
            <LocationCard asset={asset} currentAlloc={currentAlloc} />
            <WorkOrdersCard asset={asset} />
            <HistoryCard allocations={history} />
          </div>
          <aside aria-label="Resumo do ativo" className="space-y-4">
            <InfoCard asset={asset} />
            <OriginCard asset={asset} editing={d.edit.editing} onUnlink={d.unlinkInventory} onLink={() => setShowLink(true)} />
            <AllocationCard alloc={currentAlloc} />
          </aside>
        </div>
      </main>

      {showAlloc && <AllocateModal asset={asset} onClose={() => setShowAlloc(false)} onSaved={(updated) => { d.setAsset(updated); setShowAlloc(false); }} />}
      {showDelete && <DeleteModal asset={asset} onClose={() => setShowDelete(false)} onDeleted={() => nav("/painel/ativos")} />}
      {showLink && <LinkInventoryModal asset={asset} onClose={() => setShowLink(false)} onSaved={(updated) => { d.setAsset(updated); setShowLink(false); }} />}
      {showOs && d.types.length > 0 && <CreateOsModal asset={asset} types={d.types} onClose={() => setShowOs(false)} onCreate={(os) => nav(`/painel/os/${os.id}`)} />}
      {lightbox && <Lightbox image={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
}
