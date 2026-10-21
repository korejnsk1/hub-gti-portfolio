import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronDown, Copy, Eye, FileText, Layers, Search, ShieldCheck, Sparkles, UserPlus, Users, X,
} from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import { Alert, Spinner } from "../../components/ui";
import Avatar from "../../components/kit/Avatar";
import { ColorPicker, IconPicker, SectorBadge } from "./IdentityPickers";
import ModulePreview from "./ModulePreview";
import { START_COPY, configFromSector, configFromTemplate, prefixFrom, slug, startSummary } from "./moduleSetup";
import { notifySectorsChanged, sectorPath } from "./sectorUtils";
import { sectorIcon } from "./sectorIcons";

// Configurações › Módulos › Novo módulo (ADMIN). Quatro etapas — identidade, ponto de partida (modelo
// pronto ou cópia de um módulo), responsáveis e revisão — com a pré-visualização da tela de pedido ao
// lado. O módulo nasce como RASCUNHO: só aparece para quem pede depois de publicado na configuração.

const STEPS = ["Identidade", "Ponto de partida", "Responsáveis", "Revisão"];
const ROLE_LABEL = { ADMIN: "Administrador", TECHNICIAN: "Técnico", CHEFE_SETOR: "Chefe de setor", USER: "Usuário" };
const START_ICON = { blank: FileText, material: Layers, service: Sparkles, approval: ShieldCheck };

function StepNav({ step, maxReached, onGo }) {
  return (
    <ol className="flex flex-wrap items-center gap-2" aria-label="Etapas">
      {STEPS.map((label, i) => {
        const done = i < step;
        const active = i === step;
        const reachable = i <= maxReached;
        return (
          <li key={label} className="flex items-center gap-2">
            <button
              type="button" disabled={!reachable} onClick={() => onGo(i)} aria-current={active ? "step" : undefined}
              className={`flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm transition disabled:cursor-default ${active ? "bg-brand-50 font-semibold text-brand-700 dark:bg-brand-900/30 dark:text-brand-300" : reachable ? "text-slate-600 hover:bg-slate-100 dark:text-gray-300 dark:hover:bg-gray-800" : "text-slate-400 dark:text-gray-600"}`}
            >
              <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${done || active ? "bg-brand-600 text-white" : "bg-slate-200 text-slate-500 dark:bg-gray-700 dark:text-gray-400"}`}>
                {done ? <Check size={13} /> : i + 1}
              </span>
              {label}
            </button>
            {i < STEPS.length - 1 && <span className="h-px w-4 bg-slate-200 dark:bg-gray-700" />}
          </li>
        );
      })}
    </ol>
  );
}

function FieldRow({ label, help, error, children, htmlFor }) {
  return (
    <div>
      <label className="field-label" htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p> : help && <p className="mt-1 text-[11px] text-slate-400 dark:text-gray-500">{help}</p>}
    </div>
  );
}

// ── Etapa 1: identidade, com a amostra de como aparece no menu e em "Abrir chamado" ──
function IdentityStep({ form, set, setCode, setPrefix, check }) {
  const [advanced, setAdvanced] = useState(false);
  const Icon = sectorIcon(form.icon);
  const codeError = check.code;
  const prefixError = check.prefix;
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <section className="card space-y-4 p-5" aria-label="Identidade">
        <FieldRow label="Nome *" htmlFor="mw-name" help="Como o setor é conhecido por quem vai pedir.">
          <input id="mw-name" className="field-input" value={form.name} maxLength={80} placeholder="Ex.: Assessoria Jurídica" autoFocus onChange={(e) => set({ name: e.target.value })} />
        </FieldRow>
        <FieldRow label="Descrição" htmlFor="mw-desc" help="Aparece ao lado do nome na tela de abrir chamado.">
          <input id="mw-desc" className="field-input" value={form.description} maxLength={300} placeholder="Ex.: Pareceres, contratos e consultas jurídicas" onChange={(e) => set({ description: e.target.value })} />
        </FieldRow>
        <FieldRow label="Ícone"><IconPicker value={form.icon} color={form.color} onChange={(icon) => set({ icon })} /></FieldRow>
        <FieldRow label="Cor"><ColorPicker value={form.color} onChange={(color) => set({ color })} /></FieldRow>

        <div className="border-t border-slate-100 pt-3 dark:border-gray-700/60">
          <button type="button" onClick={() => setAdvanced((v) => !v)} aria-expanded={advanced || !!codeError || !!prefixError} className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-gray-400 dark:hover:text-gray-200">
            <ChevronDown size={14} className={`transition-transform ${advanced || codeError || prefixError ? "rotate-180" : ""}`} /> Avançado: código e prefixo
            <span className="font-mono text-slate-400">{form.code || "—"} · {form.prefix || "—"}</span>
          </button>
          {(advanced || codeError || prefixError) && (
            <div className="motion-fade mt-3 grid gap-3 sm:grid-cols-2">
              <FieldRow label="Código *" htmlFor="mw-code" error={codeError} help={`Vai no endereço /setor/${(form.code || "codigo").toLowerCase()} e não muda depois.`}>
                <input id="mw-code" className="field-input font-mono uppercase" value={form.code} maxLength={20} onChange={(e) => setCode(slug(e.target.value, 20))} />
              </FieldRow>
              <FieldRow label="Prefixo do número *" htmlFor="mw-prefix" error={prefixError} help={`Ex.: ${form.prefix || "JUR"}-20261019-0001`}>
                <input id="mw-prefix" className="field-input font-mono uppercase" value={form.prefix} maxLength={8} onChange={(e) => setPrefix(slug(e.target.value, 8).replace(/_/g, ""))} />
              </FieldRow>
            </div>
          )}
        </div>
      </section>

      <aside className="space-y-3" aria-label="Como vai aparecer">
        <div className="card space-y-2 p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-gray-500">No menu</p>
          <div className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 ring-1 ring-slate-200 dark:text-gray-200 dark:ring-gray-700">
            <Icon size={18} className="shrink-0" /> <span className="truncate">{form.name.trim() || "Nome do módulo"}</span>
          </div>
        </div>
        <div className="card space-y-2 p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-gray-500">Em "Abrir chamado"</p>
          <div className="flex items-center gap-3 rounded-xl border-2 border-brand-500 bg-brand-50 p-2.5 dark:border-brand-400 dark:bg-brand-900/25">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white"><Icon size={17} /></span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-brand-700 dark:text-brand-300">{form.name.trim() || "Nome do módulo"}</span>
              <span className="block truncate text-[11px] text-slate-400 dark:text-gray-500">{form.description.split(" — ")[0] || "Descrição curta"}</span>
            </span>
          </div>
        </div>
        <div className="card flex items-center gap-3 p-4">
          <SectorBadge icon={form.icon} color={form.color} />
          <p className="text-xs text-slate-500 dark:text-gray-400">Selo usado nas telas de configuração e na lista de módulos.</p>
        </div>
      </aside>
    </div>
  );
}

// ── Etapa 2: ponto de partida ──
function StartStep({ templates, modules, start, setStart, copyFrom, setCopyFrom, summary, onPreview }) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-3">
        <div role="radiogroup" aria-label="Ponto de partida" className="grid gap-3 sm:grid-cols-2">
          {templates.map((t) => {
            const Icon = START_ICON[t.key] ?? FileText;
            const on = start === t.key;
            return (
              <button
                key={t.key} type="button" role="radio" aria-checked={on} onClick={() => setStart(t.key)}
                className={`flex items-start gap-3 rounded-2xl border-2 p-4 text-left transition ${on ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20 dark:border-brand-400 dark:bg-brand-900/25" : "border-slate-200 bg-white hover:border-slate-300 dark:border-gray-700 dark:bg-gray-900 dark:hover:border-gray-600"}`}
              >
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${on ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400"}`}><Icon size={17} /></span>
                <span className="min-w-0">
                  <span className={`block text-sm font-semibold ${on ? "text-brand-700 dark:text-brand-300" : "text-slate-800 dark:text-gray-100"}`}>{t.name}</span>
                  <span className="mt-0.5 block text-xs text-slate-500 dark:text-gray-400">{t.summary}</span>
                </span>
              </button>
            );
          })}
          <div
            className={`rounded-2xl border-2 p-4 transition sm:col-span-2 ${start === START_COPY ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20 dark:border-brand-400 dark:bg-brand-900/25" : "border-slate-200 bg-white dark:border-gray-700 dark:bg-gray-900"}`}
          >
            <button type="button" role="radio" aria-checked={start === START_COPY} onClick={() => setStart(START_COPY)} disabled={modules.length === 0} className="flex w-full items-start gap-3 text-left disabled:opacity-50">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${start === START_COPY ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-500 dark:bg-gray-800 dark:text-gray-400"}`}><Copy size={17} /></span>
              <span className="min-w-0">
                <span className={`block text-sm font-semibold ${start === START_COPY ? "text-brand-700 dark:text-brand-300" : "text-slate-800 dark:text-gray-100"}`}>Copiar um módulo existente</span>
                <span className="mt-0.5 block text-xs text-slate-500 dark:text-gray-400">Traz fluxo, formulário, catálogo, tags e textos. Fotos do catálogo e responsáveis padrão não vêm junto.</span>
              </span>
            </button>
            {start === START_COPY && (
              <select aria-label="Módulo para copiar" className="field-input mt-3" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
                {modules.map((m) => <option key={m.code} value={m.code}>{m.name}{m.published ? "" : " (rascunho)"}</option>)}
              </select>
            )}
          </div>
        </div>
      </div>

      <aside className="card space-y-4 p-4 lg:sticky lg:top-4" aria-label="O que vem no ponto de partida">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300">O que já vem pronto</h2>
          <button type="button" onClick={onPreview} disabled={!summary} className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:underline disabled:opacity-40 dark:text-brand-400"><Eye size={13} /> Ver como quem pede</button>
        </div>
        {!summary ? <div className="flex justify-center py-8"><Spinner /></div> : (
          <>
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-500 dark:text-gray-400">Fluxo ({summary.statuses.length} status)</p>
              <div className="flex flex-wrap gap-1">
                {summary.statuses.map((s) => (
                  <span key={s.key} className="rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ backgroundColor: `${s.color}1f`, color: s.color }}>{s.label}</span>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-500 dark:text-gray-400">Formulário ({summary.fields.length} campo{summary.fields.length === 1 ? "" : "s"} gerais)</p>
              <ul className="space-y-0.5 text-xs text-slate-600 dark:text-gray-300">
                {summary.fields.slice(0, 8).map((f) => <li key={f.key} className="truncate">• {f.label}{f.required ? " *" : ""}</li>)}
                {summary.fields.length > 8 && <li className="text-slate-400">e mais {summary.fields.length - 8}</li>}
              </ul>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-500 dark:text-gray-400">Catálogo ({summary.types.length} {summary.types.length === 1 ? "item" : "itens"})</p>
              {summary.types.length === 0
                ? <p className="text-xs italic text-slate-400">Vazio: você cadastra os itens depois.</p>
                : <ul className="space-y-0.5 text-xs text-slate-600 dark:text-gray-300">{summary.types.slice(0, 6).map((t) => <li key={t.id} className="truncate">• {t.name}</li>)}{summary.types.length > 6 && <li className="text-slate-400">e mais {summary.types.length - 6}</li>}</ul>}
            </div>
            {(summary.tags.length > 0 || summary.approval) && (
              <p className="text-xs text-slate-500 dark:text-gray-400">
                {summary.tags.length > 0 && <>Tags: {summary.tags.map((t) => t.label).join(", ")}. </>}
                {summary.approval && "Itens com aprovação do chefe de quem pede."}
              </p>
            )}
          </>
        )}
      </aside>
    </div>
  );
}

// ── Etapa 3: gestor e equipe inicial ──
function PeopleStep({ form, set, departments, members, setMembers }) {
  const [q, setQ] = useState("");
  const [candidates, setCandidates] = useState([]);
  useEffect(() => {
    if (q.trim().length < 2) { setCandidates([]); return undefined; }
    const t = setTimeout(() => {
      api.get("/sectors/admin/member-candidates", { params: { q: q.trim() } }).then((r) => setCandidates(r.data)).catch(() => setCandidates([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  const chosen = new Set(members.map((m) => m.id));
  const nobody = !form.departmentId && members.length === 0;

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="card space-y-3 p-5" aria-label="Gestor">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300"><ShieldCheck size={14} className="text-slate-400" /> Quem gerencia</h2>
        <FieldRow label="Departamento dono" htmlFor="mw-dept" help="O chefe deste departamento vira o gestor: configura catálogo, formulário, fluxo e equipe.">
          <select id="mw-dept" className="field-input" value={form.departmentId} onChange={(e) => set({ departmentId: e.target.value })}>
            <option value="">Nenhum (a própria equipe configura)</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </FieldRow>
        {nobody && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
            Sem departamento e sem equipe, só o administrador conseguirá configurar o módulo.
          </p>
        )}
      </section>

      <section className="card space-y-3 p-5" aria-label="Equipe inicial">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300"><Users size={14} className="text-slate-400" /> Equipe inicial ({members.length})</h2>
        <p className="text-xs text-slate-500 dark:text-gray-400">Quem vai atender os pedidos. Dá para mudar depois na aba Equipe. Técnicos da GTI continuam com acesso à GTI.</p>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="field-input pl-8 text-sm" placeholder="Buscar pelo nome" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar pessoa" />
        </div>
        {q.trim().length >= 2 && candidates.length === 0 && <p className="text-xs text-slate-400">Ninguém encontrado.</p>}
        {candidates.length > 0 && (
          <ul className="max-h-56 space-y-1 overflow-y-auto">
            {candidates.map((u) => (
              <li key={u.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-gray-800/60">
                <Avatar name={u.name} src={u.photoUrl} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-slate-800 dark:text-gray-100">{u.name}</p>
                  <p className="truncate text-[11px] text-slate-400">{[ROLE_LABEL[u.role] ?? u.role, u.department].filter(Boolean).join(" · ")}</p>
                </div>
                <button type="button" disabled={chosen.has(u.id)} className="btn-secondary !px-2.5 !py-1 text-xs" onClick={() => setMembers([...members, u])}>
                  {chosen.has(u.id) ? <Check size={13} /> : <UserPlus size={13} />} {chosen.has(u.id) ? "Na equipe" : "Adicionar"}
                </button>
              </li>
            ))}
          </ul>
        )}
        {members.length > 0 && (
          <ul className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3 dark:border-gray-700/60" aria-label="Escolhidos">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-1.5 rounded-full bg-slate-100 py-0.5 pl-0.5 pr-2 text-xs text-slate-700 dark:bg-gray-800 dark:text-gray-200">
                <Avatar name={m.name} src={m.photoUrl} size="md" /> {m.name}
                <button type="button" aria-label={`Tirar ${m.name}`} onClick={() => setMembers(members.filter((x) => x.id !== m.id))} className="text-slate-400 hover:text-red-500"><X size={12} /></button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ── Etapa 4: revisão ──
function ReviewStep({ form, startLabel, summary, departments, members, onGo }) {
  const dept = departments.find((d) => String(d.id) === String(form.departmentId));
  const Row = ({ label, step, children }) => (
    <div className="flex items-start gap-3 py-3">
      <span className="w-36 shrink-0 text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-gray-500">{label}</span>
      <div className="min-w-0 flex-1 text-sm text-slate-700 dark:text-gray-200">{children}</div>
      <button type="button" onClick={() => onGo(step)} className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">Alterar</button>
    </div>
  );
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section className="card divide-y divide-slate-100 px-5 dark:divide-gray-700/60" aria-label="Resumo">
        <Row label="Módulo" step={0}>
          <div className="flex items-center gap-3">
            <SectorBadge icon={form.icon} color={form.color} />
            <div className="min-w-0">
              <p className="font-semibold">{form.name}</p>
              <p className="text-xs text-slate-500 dark:text-gray-400">{form.description || "Sem descrição"} · <span className="font-mono">{form.code} · {form.prefix}</span></p>
            </div>
          </div>
        </Row>
        <Row label="Ponto de partida" step={1}>
          <p>{startLabel}</p>
          {summary && <p className="text-xs text-slate-500 dark:text-gray-400">{summary.statuses.length} status · {summary.fields.length} campos · {summary.types.length} itens no catálogo</p>}
        </Row>
        <Row label="Gestor" step={2}>{dept ? `Chefe de ${dept.name}` : "Sem departamento (a equipe configura)"}</Row>
        <Row label="Equipe" step={2}>{members.length ? members.map((m) => m.name).join(", ") : "Ninguém ainda"}</Row>
      </section>
      <aside className="card space-y-3 p-5" aria-label="Depois de criar">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-gray-300"><CheckCircle2 size={14} className="text-emerald-500" /> O módulo nasce como rascunho</h2>
        <p className="text-sm text-slate-600 dark:text-gray-300">Ninguém o vê em "Abrir chamado" até você publicar. Em seguida você vai para a configuração, com a lista do que falta.</p>
        <ul className="space-y-1 text-xs text-slate-500 dark:text-gray-400">
          <li>• Ajuste o catálogo (os itens do modelo são exemplos)</li>
          <li>• Revise o formulário e o fluxo</li>
          <li>• Confira a pré-visualização e publique</li>
        </ul>
      </aside>
    </div>
  );
}

export default function ModuleWizardPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const copyParam = (params.get("copiar") || "").toUpperCase();

  const [step, setStep] = useState(0);
  const [maxReached, setMaxReached] = useState(0);
  const [form, setForm] = useState({ name: "", description: "", icon: "Megaphone", color: "#3b82f6", code: "", prefix: "", departmentId: "" });
  const [touched, setTouched] = useState({ code: false, prefix: false });
  const [check, setCheck] = useState({ code: null, prefix: null });
  const [templates, setTemplates] = useState([]);
  const [modules, setModules] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [start, setStart] = useState(copyParam ? START_COPY : "blank");
  const [copyFrom, setCopyFrom] = useState(copyParam);
  const [sourceConfig, setSourceConfig] = useState(null);
  const [members, setMembers] = useState([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/sectors/templates").then((r) => setTemplates(r.data)).catch(() => setError("Não foi possível carregar os modelos."));
    api.get("/departments").then((r) => setDepartments(r.data)).catch(() => {});
    api.get("/sectors/admin/overview").then((r) => {
      setModules(r.data);
      setCopyFrom((c) => (c && r.data.some((m) => m.code === c) ? c : r.data[0]?.code ?? ""));
    }).catch(() => {});
  }, []);

  // A cópia: configuração do módulo de origem (o admin lê qualquer um, inclusive rascunho)
  useEffect(() => {
    if (start !== START_COPY || !copyFrom) { setSourceConfig(null); return; }
    let stale = false;
    setSourceConfig(null);
    api.get(`/sectors/${copyFrom}/config`).then((r) => { if (!stale) setSourceConfig(r.data); }).catch(() => {});
    return () => { stale = true; };
  }, [start, copyFrom]);

  // Código e prefixo seguem o nome até a pessoa mexer neles; a disponibilidade é conferida enquanto digita
  const set = (patch) => setForm((f) => {
    const next = { ...f, ...patch };
    if (patch.name !== undefined) {
      if (!touched.code) next.code = slug(patch.name, 20);
      if (!touched.prefix) next.prefix = prefixFrom(patch.name);
    }
    return next;
  });
  useEffect(() => {
    if (!form.code && !form.prefix) { setCheck({ code: null, prefix: null }); return undefined; }
    const t = setTimeout(() => {
      api.get("/sectors/admin/check", { params: { code: form.code, prefix: form.prefix } })
        .then((r) => setCheck({ code: r.data.code ?? null, prefix: r.data.prefix ?? null })).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [form.code, form.prefix]);

  const template = templates.find((t) => t.key === start);
  const previewConfig = useMemo(() => {
    if (start === START_COPY) return sourceConfig ? configFromSector(form, sourceConfig) : null;
    return template ? configFromTemplate(form, template) : null;
  }, [start, template, sourceConfig, form]);
  const summary = useMemo(() => startSummary(previewConfig), [previewConfig]);
  const startLabel = start === START_COPY ? `Cópia de ${modules.find((m) => m.code === copyFrom)?.name ?? copyFrom}` : `Modelo: ${template?.name ?? ""}`;

  const identityOk = form.name.trim().length >= 2 && form.code.length >= 2 && form.prefix.length >= 2 && !check.code && !check.prefix;
  const startOk = start !== START_COPY || !!copyFrom;
  const canNext = [identityOk, startOk, true, true][step];

  const go = (i) => { setStep(i); setMaxReached((m) => Math.max(m, i)); window.scrollTo?.(0, 0); };

  async function create() {
    setBusy(true); setError("");
    try {
      const { data } = await api.post("/sectors", {
        name: form.name.trim(), code: form.code, prefix: form.prefix, description: form.description.trim() || null,
        departmentId: form.departmentId ? Number(form.departmentId) : null,
        settings: { icon: form.icon, color: form.color },
        ...(start === START_COPY ? { copyFrom } : { template: start }),
        memberIds: members.map((m) => m.id),
      });
      notifySectorsChanged();
      toast({ message: "Rascunho criado. Revise o que falta e publique quando estiver pronto.", type: "success" });
      navigate(sectorPath(data.code, "/configuracoes"));
    } catch (err) {
      setError(err.response?.data?.error || "Não foi possível criar o módulo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <main className="space-y-5 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <SectorBadge icon={form.icon} color={form.color} />
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Novo módulo{form.name.trim() ? ` · ${form.name.trim()}` : ""}</h1>
              <p className="text-xs text-slate-500 dark:text-gray-400">Um setor que recebe solicitações pelo sistema, com catálogo, formulário, fluxo e equipe próprios.</p>
            </div>
          </div>
          <Link to="/painel/modulos" className="btn-secondary px-3.5 py-2 text-sm"><X size={14} /> Cancelar</Link>
        </div>

        <StepNav step={step} maxReached={maxReached} onGo={go} />
        <Alert message={error} />

        <div key={step} className="motion-rise">
          {step === 0 && (
            <IdentityStep
              form={form} set={set} check={check}
              setCode={(code) => { setTouched((t) => ({ ...t, code: true })); setForm((f) => ({ ...f, code })); }}
              setPrefix={(prefix) => { setTouched((t) => ({ ...t, prefix: true })); setForm((f) => ({ ...f, prefix })); }}
            />
          )}
          {step === 1 && (
            <StartStep
              templates={templates} modules={modules} start={start} setStart={setStart}
              copyFrom={copyFrom} setCopyFrom={setCopyFrom} summary={summary} onPreview={() => setPreviewOpen(true)}
            />
          )}
          {step === 2 && <PeopleStep form={form} set={set} departments={departments} members={members} setMembers={setMembers} />}
          {step === 3 && <ReviewStep form={form} startLabel={startLabel} summary={summary} departments={departments} members={members} onGo={go} />}
        </div>

        {/* Prévia: no ponto de partida (quando aberta) e na revisão; volta ao início a cada etapa */}
        {previewConfig && ((step === 1 && previewOpen) || step === 3) && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300">Como quem pede vai ver</h2>
              {step !== 3 && <button type="button" onClick={() => setPreviewOpen(false)} className="text-xs text-slate-500 hover:text-slate-700 dark:text-gray-400">Esconder</button>}
            </div>
            <ModulePreview config={previewConfig} code="PREVIA" resetKey={`${start}-${copyFrom}-${step}`} />
          </div>
        )}

        <div className="sticky bottom-10 z-10 flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/90 px-4 py-3 backdrop-blur dark:border-gray-700 dark:bg-gray-900/90">
          <button type="button" onClick={() => go(step - 1)} disabled={step === 0} className="btn-secondary px-4 py-2 text-sm disabled:opacity-40"><ArrowLeft size={14} /> Voltar</button>
          <span className="text-xs text-slate-400 dark:text-gray-500">Etapa {step + 1} de {STEPS.length}</span>
          {step < STEPS.length - 1 ? (
            <button type="button" onClick={() => go(step + 1)} disabled={!canNext} className="btn-primary px-4 py-2 text-sm">Continuar <ArrowRight size={14} /></button>
          ) : (
            <button type="button" onClick={create} disabled={busy || !identityOk} className="btn-primary px-4 py-2 text-sm">
              {busy ? <Spinner className="h-4 w-4 !text-white" /> : <CheckCircle2 size={14} />} Criar rascunho
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
