import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Headset, LogOut, ShieldCheck, Truck, Users } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import NewRequestFlow from "../sector/NewRequestPage";
import Stepper from "./Stepper";
import { Alert, Spinner } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import AnyDeskStep from "./AnyDeskStep";
import BeneficiaryBox from "./BeneficiaryBox";
import CategoryPicker from "./CategoryPicker";
import { N1TipsBox, SimilarTicketsNotice } from "./Notices";
import SubcategoryOptions from "./SubcategoryOptions";
import TicketCreated from "./SuccessScreens";
import { getCategoryColorClass, getCategoryIcon } from "./categories";
import { sectorIcon } from "../sector/sectorIcons";
import useNewTicket from "./useNewTicket";

// Abrir chamado em duas etapas: o tipo do problema (à esquerda) e os detalhes que ele pede (à direita,
// que muda conforme a escolha). O servidor decide a categoria final, a aprovação e o encaminhamento.


// Setor do chamado, em trilho à esquerda das categorias: a GTI (suporte de TI) ou um módulo de setor
// com catálogo próprio (ex: ASCOM). Ao escolher, ao lado abrem as categorias/materiais daquele setor.
// Setores ainda sem módulo aparecem desabilitados ("em breve").
function SectorRail({ options, value, onChange }) {
  return (
    <nav aria-label="Setor do chamado" className="card p-3 lg:sticky lg:top-8">
      <h2 className="mb-2 hidden px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-gray-500 lg:block">Setor</h2>
      <ul className="flex gap-2 overflow-x-auto lg:flex-col lg:gap-1.5 lg:overflow-visible">
        {options.map((o) => {
          const active = o.key === value && !o.soon;
          const Icon = o.icon;
          return (
            <li key={o.key} className="shrink-0 lg:shrink">
              <button
                type="button" onClick={() => !o.soon && onChange(o.key)} disabled={o.soon} aria-pressed={active} aria-current={active ? "true" : undefined}
                title={o.soon ? `${o.label} — em breve` : o.hint}
                className={`flex w-full items-center gap-3 rounded-xl border-2 p-2.5 text-left transition ${o.soon
                  ? "cursor-not-allowed border-dashed border-slate-200 opacity-60 dark:border-gray-700"
                  : active
                    ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20 dark:border-brand-400 dark:bg-brand-900/25"
                    : "border-transparent hover:bg-slate-50 dark:hover:bg-gray-800"}`}
              >
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${active ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400"}`}><Icon size={17} /></span>
                <span className="min-w-0">
                  <span className={`block text-sm font-semibold ${active ? "text-brand-700 dark:text-brand-300" : "text-slate-800 dark:text-gray-100"}`}>{o.label}</span>
                  <span className="hidden text-[11px] text-slate-400 dark:text-gray-500 lg:block">{o.soon ? "Em breve" : o.short}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function CharHint({ value }) {
  if (!value.length) return null;
  return <p className={`mt-1 text-xs ${value.length < 5 ? "text-amber-600 dark:text-amber-400" : "text-slate-400 dark:text-gray-500"}`}>{value.length < 5 ? `${value.length} / 5 mínimo` : `${value.length} caracteres`}</p>;
}

export default function NewTicketPage() {
  const nav = useNavigate();
  const { user, logout } = useAuth();
  const t = useNewTicket();
  const detailsRef = useRef(null);
  const [params, setParams] = useSearchParams();
  const [sectors, setSectors] = useState([]);

  useEffect(() => { api.get("/sectors").then((r) => setSectors(r.data)).catch(() => {}); }, []);

  const [flowStep, setFlowStep] = useState(1); // etapa do pedido a um módulo de setor (ASCOM...)

  // "gti" (padrão) ou o código de um módulo ativo, em minúsculas (?setor=ascom). GERH e GTRAN ainda não
  // têm módulo: aparecem desabilitados.
  const options = [
    { key: "gti", label: "GTI", short: "Suporte de TI", hint: "Suporte de TI: computador, rede, acessos, impressora", icon: Headset },
    ...sectors.map((s) => ({ key: s.code.toLowerCase(), label: s.name, short: s.description?.split(" — ")[0] ?? "", hint: s.description ?? "", icon: sectorIcon(s.icon) })),
    ...[{ key: "gerh", label: "GERH", icon: Users }, { key: "gtran", label: "GTRAN", icon: Truck }]
      .filter((x) => !sectors.some((s) => s.code.toLowerCase() === x.key))
      .map((x) => ({ ...x, soon: true })),
  ];
  const wanted = (params.get("setor") || "gti").toLowerCase();
  const sectorKey = options.some((o) => o.key === wanted && !o.soon) ? wanted : "gti";
  const chooseSector = (key) => setParams(key === "gti" ? {} : { setor: key }, { replace: true });
  const steps = ["Setor", sectorKey === "gti" ? "Tipo do problema" : "Material", "Detalhes"];
  const { category } = t;
  const step = 1 + (sectorKey === "gti" ? t.step : flowStep);

  // Em telas estreitas os detalhes ficam abaixo da lista: ao escolher a categoria, leva até eles
  useEffect(() => {
    if (!t.form.categoryId || window.innerWidth >= 1024) return undefined;
    const id = setTimeout(() => detailsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    return () => clearTimeout(id);
  }, [t.form.categoryId]);

  if (t.created) return <TicketCreated created={t.created} userName={user?.name || ""} />;

  const CatIcon = category ? getCategoryIcon(category) : null;

  return (
    <div className="flex min-h-screen flex-col bg-canvas dark:bg-gray-950">
      <header className="flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4 dark:border-gray-700 dark:bg-gray-900">
        <button type="button" onClick={() => nav("/")} className="flex items-center gap-1.5 text-sm text-slate-500 transition hover:text-slate-700 dark:text-gray-400 dark:hover:text-gray-200"><ArrowLeft size={16} /> Voltar</button>
        <span className="h-4 w-px bg-slate-200 dark:bg-gray-700" />
        <h1 className="text-sm font-semibold text-slate-800 dark:text-gray-100">Abrir chamado</h1>
        <div className="ml-auto flex items-center gap-4">
          <div className="hidden items-center gap-2 sm:flex" aria-label="Chamado aberto por">
            <Avatar name={user?.name} userId={user?.id} src={user?.photoUrl} size="lg" />
            <div className="leading-tight">
              <p className="max-w-[14rem] truncate text-sm font-medium text-slate-800 dark:text-gray-100">{user?.name}</p>
              <p className="max-w-[14rem] truncate text-[11px] text-slate-400 dark:text-gray-500">{user?.department?.name || "Sem setor"}</p>
            </div>
          </div>
          <button type="button" onClick={async () => { await logout(); nav("/"); }} className="flex items-center gap-1.5 text-sm text-slate-500 transition hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400"><LogOut size={16} /> Sair</button>
        </div>
      </header>

      <main className="w-full flex-1 p-4 md:p-8">
        <Stepper step={step} steps={steps} />

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[14rem_380px_minmax(0,1fr)]">
          <SectorRail options={options} value={sectorKey} onChange={chooseSector} />

          {sectorKey !== "gti" ? (
            <NewRequestFlow key={sectorKey} code={sectorKey.toUpperCase()} onStep={setFlowStep} />
          ) : (
          <>
          <section aria-label="Tipo do problema" className="card p-6 lg:sticky lg:top-8">
            <div className="mb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-gray-100">Tipo do problema</h2>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Selecione a categoria que melhor descreve</p>
            </div>
            <CategoryPicker categories={t.categories} selectedId={t.form.categoryId} onSelect={t.selectCategory} />
          </section>

          <section ref={detailsRef} aria-label="Detalhes" className="card min-h-[420px] scroll-mt-4 p-6">
            {!category ? (
              <div className="flex flex-col items-center justify-center gap-3 py-16 text-center text-slate-400 dark:text-gray-600">
                <ArrowLeft size={22} className="rotate-90 opacity-60 lg:rotate-180" />
                <p className="text-sm">Selecione uma categoria para ver os detalhes</p>
              </div>
            ) : (
              <div key={category.id} className="motion-rise space-y-4">
                {t.catTips.length > 0 && !t.isRemote && category.allowsFreeText && <N1TipsBox tips={t.catTips} title={category.name} />}

                <div className="flex items-center gap-3">
                  {CatIcon && !t.isRemote && <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${getCategoryColorClass(category)}`}><CatIcon size={19} /></span>}
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-gray-100">{category.name}</h2>
                    <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">
                      {t.isRemote ? "Informe seu código AnyDesk para o técnico se conectar" : category.allowsFreeText ? "Descreva o problema com detalhes" : "Selecione a opção que mais se encaixa"}
                    </p>
                  </div>
                </div>

                {t.similar.length > 0 && <SimilarTicketsNotice tickets={t.similar} forOther={t.forOther} />}

                {t.isRemote && (
                  <AnyDeskStep
                    value={t.form.anyDeskCode}
                    onChange={(v) => t.setForm({ ...t.form, anyDeskCode: v })}
                    description={t.form.freeTextDescription}
                    onDescriptionChange={(v) => t.setForm({ ...t.form, freeTextDescription: v })}
                  />
                )}

                {!t.isRemote && category.allowsFreeText && (
                  <div>
                    <label htmlFor="nt-desc" className="field-label">Descrição do problema</label>
                    <textarea id="nt-desc" rows={5} className="field-input resize-none" placeholder="Descreva o problema com o máximo de detalhes possível..." value={t.form.freeTextDescription} onChange={(e) => t.setForm({ ...t.form, freeTextDescription: e.target.value })} autoFocus />
                    <CharHint value={t.form.freeTextDescription} />
                  </div>
                )}

                {!t.isRemote && !category.allowsFreeText && <SubcategoryOptions t={t} />}

                {(category.allowsBeneficiary ?? true) && (
                  <BeneficiaryBox open={t.forOther} onToggle={t.toggleForOther} value={t.beneficiary} onChange={t.setBeneficiary} departments={t.departments} />
                )}

                <Alert message={t.error} />

                <div className="flex gap-2 pt-1">
                  <button type="button" disabled={t.submitting || !t.canSubmit()} onClick={t.submit} className="btn-primary flex-1">
                    {t.submitting
                      ? <><Spinner className="h-4 w-4" /> Enviando...</>
                      : t.requiresApproval ? <><ShieldCheck size={16} /> Enviar para aprovação</> : <><CheckCircle2 size={16} /> Abrir chamado</>}
                  </button>
                </div>
              </div>
            )}
          </section>
          </>
          )}
        </div>
      </main>
    </div>
  );
}
