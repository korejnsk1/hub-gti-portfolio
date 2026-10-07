import { useState } from "react";
import { Check, ClipboardList, Edit2, Star } from "lucide-react";
import { Linkify, Spinner } from "../../components/ui";
import { NUCLEO_LABEL } from "./constants";

// Dados do chamado em lista compacta (rótulo e valor); o que está vazio não aparece. A
// descrição vem primeiro, porque é o que o técnico precisa ler antes de tudo.

function Row({ label, children }) {
  if (children == null || children === "") return null;
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium text-slate-400 dark:text-gray-500">{label}</dt>
      <dd className="break-words text-sm text-slate-800 dark:text-gray-100">{children}</dd>
    </div>
  );
}

function LinkButton({ onClick, children }) {
  return <button type="button" onClick={onClick} className="text-left text-brand-600 hover:underline dark:text-brand-400">{children}</button>;
}

function Block({ title, children }) {
  return (
    <div className="border-l-2 border-slate-200 pl-3 dark:border-gray-700">
      <p className="mb-0.5 text-[11px] font-medium text-slate-400 dark:text-gray-500">{title}</p>
      {children}
    </div>
  );
}

function CategoryEditor({ categories, current, saving, onSave, onCancel }) {
  const [categoryId, setCategoryId] = useState(String(current.category?.id ?? ""));
  const [subcategoryId, setSubcategoryId] = useState(String(current.subcategory?.id ?? ""));
  const cat = categories.find((c) => c.id === Number(categoryId));
  const needsSub = cat && !cat.allowsFreeText && cat.code !== "REMOTE";
  return (
    <div className="space-y-2.5 rounded-xl bg-slate-50 px-3 py-3 dark:bg-gray-800/60 sm:col-span-2">
      <div className="text-xs font-medium text-slate-500 dark:text-gray-400">Alterar categoria</div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setSubcategoryId(""); }} className="field-input text-sm" autoFocus aria-label="Categoria">
          <option value="">Categoria…</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={subcategoryId} onChange={(e) => setSubcategoryId(e.target.value)} disabled={!needsSub} className="field-input text-sm disabled:opacity-40" aria-label="Subcategoria">
          <option value="">{needsSub ? "Subcategoria…" : "— (não aplicável)"}</option>
          {needsSub && cat.subcategories?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => onSave(categoryId, subcategoryId)} disabled={saving || !categoryId} className="btn-primary px-3 py-1.5 text-xs disabled:opacity-60">
          {saving ? <Spinner className="h-3 w-3 !text-white" /> : <Check size={12} />} Salvar
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary px-3 py-1.5 text-xs">Cancelar</button>
      </div>
    </div>
  );
}

export default function DataCard({ ticket, inventoryRequests, categories, canEditCategory, catSaving, onSaveCategory, onOpenUser }) {
  const [editing, setEditing] = useState(false);
  const t = ticket;
  const person = t.beneficiaryName
    ? { label: "Para", name: t.beneficiaryName, matricula: t.beneficiaryMatricula, email: t.beneficiaryEmail, dept: t.beneficiaryDept || t.department }
    : { label: "Solicitante", name: t.requesterName, matricula: t.requesterMatricula, email: t.requesterEmail, dept: t.department };

  return (
    <div className="card space-y-4 p-5">
      {t.freeTextDescription && (
        <p className="max-w-[68ch] whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800 dark:text-gray-100"><Linkify text={t.freeTextDescription} /></p>
      )}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <Row label={person.label}>
          {t.beneficiaryName || !t.requesterId ? person.name : <LinkButton onClick={() => onOpenUser(t.requesterId)}>{person.name}</LinkButton>}
        </Row>
        <Row label="Setor">{person.dept}</Row>
        <Row label="Matrícula">{person.matricula}</Row>
        <Row label="E-mail">{person.email}</Row>
        {t.beneficiaryName && (
          <Row label="Aberto por">{t.requesterId ? <LinkButton onClick={() => onOpenUser(t.requesterId)}>{t.requesterName}</LinkButton> : t.requesterName}</Row>
        )}
        {editing ? (
          <CategoryEditor
            categories={categories}
            current={t}
            saving={catSaving}
            onSave={async (c, s) => { if (await onSaveCategory(c, s)) setEditing(false); }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <>
            <Row label="Categoria">{t.category?.name}</Row>
            <Row label="Subcategoria">
              {t.subcategory?.name && (
                <span className="inline-flex items-center gap-1">
                  {t.subcategory.name}
                  {canEditCategory && (
                    <button type="button" onClick={() => setEditing(true)} title="Alterar categoria" aria-label="Alterar categoria" className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-brand-600 dark:hover:bg-gray-700">
                      <Edit2 size={12} />
                    </button>
                  )}
                </span>
              )}
            </Row>
          </>
        )}
        <Row label="Unidade">{t.unit?.name}</Row>
        <Row label="Núcleo">{t.nucleoResponsavel && (NUCLEO_LABEL[t.nucleoResponsavel] ?? t.nucleoResponsavel)}</Row>
      </dl>

      {inventoryRequests.length > 0 && (
        <Block title="Itens solicitados do estoque">
          <ul className="space-y-1">
            {inventoryRequests.map((r, i) => (
              <li key={i} className="flex items-center gap-1.5 text-sm text-slate-700 dark:text-gray-200">
                <ClipboardList size={13} className="shrink-0 text-slate-400" /> {r.itemName} <span className="text-slate-400 dark:text-gray-500">× {r.quantity}</span>
              </li>
            ))}
          </ul>
        </Block>
      )}

      {t.cause && <Block title="Causa do problema"><p className="whitespace-pre-wrap text-sm text-slate-800 dark:text-gray-100">{t.cause}</p></Block>}
      {t.solution && <Block title="Solução aplicada"><p className="whitespace-pre-wrap text-sm text-slate-800 dark:text-gray-100">{t.solution}</p></Block>}

      {t.feedback && (
        <Block title="Avaliação do solicitante">
          <div className="flex items-center gap-2">
            <span className="flex gap-0.5" aria-label={`${t.feedback.rating} de 5`}>
              {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={13} className={n <= t.feedback.rating ? "fill-amber-400 text-amber-400" : "text-slate-300 dark:text-gray-600"} />)}
            </span>
            <span className="text-xs font-semibold text-slate-600 dark:text-gray-300">{t.feedback.rating}/5</span>
          </div>
          <p className="mt-1 text-sm italic text-slate-600 dark:text-gray-300">{t.feedback.comment ? `"${t.feedback.comment}"` : "Sem comentário"}</p>
        </Block>
      )}
    </div>
  );
}
