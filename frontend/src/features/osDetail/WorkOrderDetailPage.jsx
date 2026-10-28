import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { AlertTriangle, Info, X } from "lucide-react";
import { Spinner } from "../../components/ui";
import DeliveryTermModal from "../../components/DeliveryTermModal";
import GuestPickupModal from "../../components/GuestPickupModal";
import DeleteOsModal from "./DeleteOsModal";
import EventItemsCard from "./EventItemsCard";
import FireWebhookModal from "./FireWebhookModal";
import { ConfirmDeleteImage, Lightbox } from "./ImageDialogs";
import InfoCard from "./InfoCard";
import LinkTicketModal from "./LinkTicketModal";
import { AssetsCards, FlagsCard, ImagesCard, LinkedTicketsCard, PreVisitaCard, PreVisitaStepper } from "./MainCards";
import OsHeader from "./OsHeader";
import ReopenOsModal from "./ReopenOsModal";
import ReturnItemsModal from "./ReturnItemsModal";
import { AuthorizationCard, DatesCard, DeliveryTermCard, HistoryCard, TeamCard } from "./SideCards";
import TransitionModal from "./TransitionModal";
import useOsDetail from "./useOsDetail";
import WorkTimeCard from "./WorkTimeCard";

// Detalhe da OS: cabeçalho fixo com as ações do momento, os dados e pendências à esquerda e, à
// direita, o andamento (datas, autorização, termo de recebimento, equipe, histórico). As regras
// (quem pode o quê e em que ordem) continuam no servidor; a tela só as reflete.

export default function WorkOrderDetailPage() {
  const { id } = useParams();
  const d = useOsDetail(id);
  const { os } = d;

  const [transition, setTransition] = useState(null);
  const [showLink, setShowLink] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [showReopen, setShowReopen] = useState(false);
  const [showReturn, setShowReturn] = useState(false);
  const [showDelivery, setShowDelivery] = useState(false);
  const [showGuest, setShowGuest] = useState(false);
  const [webhookToFire, setWebhookToFire] = useState(null);
  const [imageToDelete, setImageToDelete] = useState(null);
  const [lightbox, setLightbox] = useState(null);

  // Por que "Iniciar"/"Concluir" estão travados, em texto visível (o botão também mostra no hover).
  // O motivo da pré-visita já aparece na própria linha das etapas.
  const blockers = useMemo(() => {
    if (!os) return [];
    const all = os.allowedNext.filter((n) => n !== "CANCELADA").map(d.blockerFor).filter(Boolean);
    return [...new Set(all)].filter((b) => !(os.preVisita && /pré-requisito/.test(b)));
  }, [os, d.blockerFor]);

  if (d.loadErr) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-canvas dark:bg-gray-950">
        <AlertTriangle size={32} className="text-red-400" />
        <p className="text-slate-600 dark:text-gray-400">Não foi possível carregar a OS.</p>
        <button type="button" onClick={d.load} className="btn-secondary px-4 py-2 text-sm">Tentar novamente</button>
      </div>
    );
  }
  if (!os) {
    return <div className="flex min-h-screen items-center justify-center bg-canvas dark:bg-gray-950"><Spinner className="h-8 w-8" /></div>;
  }

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <OsHeader
        os={os}
        types={d.types}
        canEdit={d.canEdit}
        editing={d.edit.editing}
        isAdmin={d.isAdmin}
        webhooks={d.webhooks}
        blockerFor={d.blockerFor}
        pendingReturnItems={d.pendingReturnItems}
        on={{
          transition: setTransition,
          returnItems: () => setShowReturn(true),
          edit: d.edit.start,
          reopen: () => setShowReopen(true),
          webhook: setWebhookToFire,
          remove: () => setShowDelete(true),
        }}
      />

      <main className="mx-auto max-w-[81.25rem] space-y-4 p-4 md:p-6">
        {d.err && (
          <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
            <AlertTriangle size={15} className="shrink-0" /> <span className="flex-1">{d.err}</span>
            <button type="button" onClick={() => d.setErr("")} aria-label="Fechar aviso"><X size={14} /></button>
          </div>
        )}

        <PreVisitaStepper os={os} />

        {blockers.length > 0 && (
          <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300">
            <Info size={15} className="mt-0.5 shrink-0" />
            <span>{blockers.join(" · ")}</span>
          </div>
        )}

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-w-0 space-y-4">
            {os.work && d.osRules.workTime && (
              <WorkTimeCard os={os} user={d.user} myWork={d.myWork} issue={d.workIssue} onStart={d.startWork} onStop={d.stopWork} />
            )}
            <InfoCard os={os} units={d.units} edit={d.edit} err={d.err} onOpenImage={setLightbox} />
            <FlagsCard os={os} onAdd={d.addFlag} onResolve={d.resolveFlag} />
            {d.isEvento && <EventItemsCard os={os} canEdit={d.canEdit} onUpdated={d.setOs} />}
            <AssetsCards os={os} />
            <PreVisitaCard os={os} />
            <ImagesCard os={os} isAdmin={d.isAdmin} uploading={d.uploading} onUpload={d.uploadImages} onOpen={setLightbox} onAskDelete={setImageToDelete} />
            <LinkedTicketsCard os={os} canEdit={d.canEdit} onLink={() => setShowLink(true)} onUnlink={d.unlinkTicket} />
          </div>

          <aside aria-label="Andamento da OS" className="space-y-4">
            <DatesCard os={os} />
            <AuthorizationCard os={os} canEdit={d.canEdit} onSetAuthorizer={d.setAuthorizer} />
            <DeliveryTermCard
              os={os}
              user={d.user}
              canEdit={d.canEdit}
              generatingTerm={d.generatingTerm}
              onSetRecipient={d.setRecipient}
              onAccept={() => setShowDelivery(true)}
              onGuestPickup={() => setShowGuest(true)}
              onGeneratePdf={d.generateDeliveryTerm}
              onOpenPhoto={setLightbox}
            />
            <TeamCard os={os} techs={d.techs} canEdit={d.canEdit} onAdd={d.addTecnico} onRemove={d.removeTecnico} />
            <HistoryCard os={os} />
          </aside>
        </div>
      </main>

      {transition && (
        <TransitionModal
          toStatus={transition}
          onConfirm={async (payload) => { if (await d.doTransition(payload)) setTransition(null); }}
          onClose={() => setTransition(null)}
          initialProblema={os.problema ?? ""}
          initialSolucao={os.solucao ?? ""}
          requiresDeliveryPhoto={transition === "CONCLUIDA" && os.deliveryTermStatus !== "NOT_REQUIRED"}
        />
      )}
      {showLink && <LinkTicketModal onLink={async (ticketId) => { if (await d.linkTicket(ticketId)) setShowLink(false); }} onClose={() => setShowLink(false)} />}
      {showDelete && <DeleteOsModal osNumber={os.osNumber} onConfirm={async () => { if (!(await d.deleteOs())) setShowDelete(false); }} onClose={() => setShowDelete(false)} />}
      {showReopen && <ReopenOsModal osNumber={os.osNumber} onConfirm={async (note) => { await d.doReopen(note); setShowReopen(false); }} onClose={() => setShowReopen(false)} />}
      {webhookToFire && <FireWebhookModal webhook={webhookToFire} osNumber={os.osNumber} onConfirm={async () => { await d.fireWebhook(webhookToFire); setWebhookToFire(null); }} onClose={() => setWebhookToFire(null)} />}
      {imageToDelete && <ConfirmDeleteImage image={imageToDelete} onConfirm={d.deleteImage} onClose={() => setImageToDelete(null)} />}
      {lightbox && <Lightbox image={lightbox} onClose={() => setLightbox(null)} />}
      {showReturn && <ReturnItemsModal os={os} activeRows={d.pendingReturnItems} onClose={() => setShowReturn(false)} onConfirmed={(updated) => { d.setOs(updated); setShowReturn(false); }} />}
      {showDelivery && <DeliveryTermModal os={os} onClose={() => setShowDelivery(false)} onConfirmed={(updated) => { d.setOs(updated); setShowDelivery(false); }} />}
      {showGuest && <GuestPickupModal os={os} onClose={() => setShowGuest(false)} onConfirmed={(updated) => { d.setOs(updated); setShowGuest(false); }} />}
    </div>
  );
}
