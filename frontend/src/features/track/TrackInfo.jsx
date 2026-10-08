import { CheckCircle2, MessageSquare, Star } from "lucide-react";
import { Linkify } from "../../components/ui";

// Dados do chamado (descrição primeiro, depois uma lista compacta) e a avaliação já enviada.

function Row({ label, children }) {
  if (!children) return null;
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium text-slate-400 dark:text-gray-500">{label}</dt>
      <dd className="break-words text-sm text-slate-800 dark:text-gray-100">{children}</dd>
    </div>
  );
}

export function InfoCard({ ticket: t }) {
  return (
    <div className="card space-y-4 p-5">
      <h2 className="text-sm font-semibold text-slate-900 dark:text-gray-100">Sobre o chamado</h2>
      {t.freeTextDescription && (
        <p className="max-w-[68ch] whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800 dark:text-gray-100"><Linkify text={t.freeTextDescription} /></p>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <Row label="Solicitante">{t.beneficiaryName || t.requesterName}</Row>
        <Row label="Setor">{t.department}</Row>
        <Row label="Categoria">{t.category}</Row>
        <Row label="Subcategoria">{t.subcategory}</Row>
      </dl>
    </div>
  );
}

export function FeedbackSummary({ feedback }) {
  return (
    <div className="card space-y-2.5 p-4">
      <p className="flex items-center gap-2 text-sm text-slate-700 dark:text-gray-200"><CheckCircle2 size={16} className="shrink-0 text-slate-400" /> Avaliação enviada. Obrigado!</p>
      {feedback && (
        <>
          <div className="flex items-center gap-2 pl-6">
            <span className="flex gap-0.5">
              {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={13} className={n <= feedback.rating ? "fill-amber-400 text-amber-400" : "text-slate-200 dark:text-gray-700"} />)}
            </span>
            <span className="text-xs text-slate-500 dark:text-gray-400">{feedback.rating}/5</span>
          </div>
          {feedback.comment && <p className="pl-6 text-sm italic text-slate-600 dark:text-gray-300">"{feedback.comment}"</p>}
          {feedback.adminResponse && (
            <div className="ml-6 border-l-2 border-brand-200 pl-3 dark:border-brand-800">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-brand-600 dark:text-brand-400"><MessageSquare size={12} /> Resposta da equipe</p>
              <p className="mt-0.5 text-sm text-slate-600 dark:text-gray-300">{feedback.adminResponse}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
