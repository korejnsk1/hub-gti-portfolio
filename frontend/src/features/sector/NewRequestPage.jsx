import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, CheckCircle2, ImageOff, Info, Paperclip, Phone, X, ZoomIn } from "lucide-react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { Alert, Field, Spinner } from "../../components/ui";
import { Lightbox } from "../osDetail/ImageDialogs";
import { SectorLoading, formatBytes, sectorPath, todayStr, useSectorConfig } from "./sectorUtils";

// Pedido a um módulo de setor, feito pela tela "Abrir chamado" (aba do setor ao lado da GTI), no mesmo
// molde da abertura de chamado da GTI: à esquerda o material (com foto), à direita os detalhes, que
// são os campos do formulário do setor (Sector.formFields). O servidor valida tudo e numera o pedido.

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_FILES = 10;
const ACCEPT = ".jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.rar,.psd,.ai,.eps,.cdr,.svg,.mp4";

function Radio({ selected }) {
  return (
    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition ${selected ? "border-brand-500 bg-brand-500" : "border-slate-300 dark:border-gray-600"}`}>
      {selected && <span className="h-2 w-2 rounded-full bg-white" />}
    </span>
  );
}

// Primeira etapa: o material, em lista com a foto de exemplo (clicar na foto amplia)
function TypePicker({ types, selectedId, onSelect, onZoom }) {
  return (
    <div role="radiogroup" aria-label="Material" className="motion-stagger space-y-2">
      {types.map((t) => {
        const selected = selectedId === t.id;
        return (
          <div
            key={t.id}
            className={`flex w-full items-center gap-3 rounded-xl border-2 p-2.5 text-left transition duration-150 ${selected
              ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20 dark:border-brand-400 dark:bg-brand-900/25"
              : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-gray-700 dark:bg-gray-800/40 dark:hover:border-gray-600 dark:hover:bg-gray-800"}`}
          >
            <button
              type="button" onClick={() => t.photo && onZoom({ url: t.photo, originalName: t.name })} disabled={!t.photo}
              aria-label={`Ampliar foto de ${t.name}`} title={t.photo ? "Ampliar foto de exemplo" : undefined}
              className="group relative h-12 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-100 dark:bg-gray-800"
            >
              {t.photo ? (
                <>
                  <img src={t.photo} alt="" loading="lazy" className="h-full w-full object-cover" />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white opacity-0 transition group-hover:opacity-100"><ZoomIn size={15} /></span>
                </>
              ) : <span className="flex h-full items-center justify-center text-slate-300 dark:text-gray-600"><ImageOff size={18} /></span>}
            </button>
            <button type="button" role="radio" aria-checked={selected} data-type={t.id} onClick={() => onSelect(t)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <span className="min-w-0 flex-1">
                <span className={`block text-sm font-semibold ${selected ? "text-brand-700 dark:text-brand-300" : "text-slate-800 dark:text-gray-100"}`}>{t.name}</span>
                <span className="mt-0.5 block truncate text-xs text-slate-400 dark:text-gray-500">{t.specs || (t.requiresQuantity ? "Material impresso" : "Material digital")}</span>
              </span>
              <Radio selected={selected} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function FilesField({ field, files, onChange, error }) {
  const input = useRef(null);
  const [localError, setLocalError] = useState("");

  function add(list) {
    const next = [...files];
    for (const f of list) {
      if (f.size > MAX_BYTES) { setLocalError(`"${f.name}" passa de 15 MB.`); continue; }
      if (next.length >= (field.maxFiles ?? MAX_FILES)) { setLocalError(`Máximo de ${field.maxFiles ?? MAX_FILES} arquivos.`); break; }
      next.push(f);
    }
    onChange(next);
  }

  return (
    <Field label={`${field.label}${field.required ? " *" : ""}`} error={error || localError}>
      <div className="space-y-2">
        <button type="button" onClick={() => input.current?.click()} className="btn-secondary w-full justify-start text-slate-500 dark:text-gray-400">
          <Paperclip size={15} /> Adicionar arquivo
        </button>
        <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => { setLocalError(""); add([...e.target.files]); e.target.value = ""; }} />
        {files.length > 0 && (
          <ul className="space-y-1">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-sm dark:bg-gray-800/60">
                <Paperclip size={13} className="shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-gray-200">{f.name}</span>
                <span className="shrink-0 text-xs text-slate-400">{formatBytes(f.size)}</span>
                <button type="button" onClick={() => onChange(files.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-500" title="Remover"><X size={14} /></button>
              </li>
            ))}
          </ul>
        )}
        {field.help && <p className="text-xs text-slate-400 dark:text-gray-500">{field.help}</p>}
      </div>
    </Field>
  );
}

function FieldInput({ field, value, onChange, error }) {
  const common = { id: `sf-${field.key}`, value: value ?? "", className: "field-input" };
  let control;
  if (field.type === "textarea") {
    control = <textarea {...common} rows={field.key === "conteudo" ? 7 : 4} className="field-input resize-none" onChange={(e) => onChange(e.target.value)} />;
  } else if (field.type === "select") {
    control = (
      <select {...common} onChange={(e) => onChange(e.target.value)}>
        <option value="">Selecione…</option>
        {field.options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  } else if (field.type === "date") {
    control = <input {...common} type="date" min={field.semantic ? todayStr() : undefined} onChange={(e) => onChange(e.target.value)} />;
  } else if (field.type === "number") {
    control = <input {...common} type="number" min={field.min ?? 0} inputMode="numeric" onChange={(e) => onChange(e.target.value)} />;
  } else {
    control = <input {...common} type="text" maxLength={191} onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <Field label={`${field.label}${field.required ? " *" : ""}`} error={error}>
      {control}
      {field.help && !error && <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">{field.help}</p>}
    </Field>
  );
}

const applies = (field, type) =>
  (!field.showWhen?.typeName || field.showWhen.typeName === type.name) && (!field.onlyIfType || type[field.onlyIfType]);

export default function NewRequestFlow({ code, onStep }) {
  const nav = useNavigate();
  const { user } = useAuth();
  const { config, error: loadError } = useSectorConfig(code);
  const detailsRef = useRef(null);

  const [type, setType] = useState(null);
  const [answers, setAnswers] = useState({});
  const [files, setFiles] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(null);
  const [zoom, setZoom] = useState(null);

  const prefill = useMemo(() => ({
    department: user?.department?.name ?? "",
    name: user?.name ?? "",
    phone: user?.telefone ?? "",
  }), [user]);

  useEffect(() => { onStep?.(type ? 2 : 1); }, [type?.id]);

  // Em telas estreitas os detalhes ficam abaixo da lista: ao escolher o material, leva até eles
  useEffect(() => {
    if (!type || window.innerWidth >= 1024) return undefined;
    const id = setTimeout(() => detailsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    return () => clearTimeout(id);
  }, [type?.id]);

  if (!config) return <SectorLoading error={loadError} />;

  const fields = config.formFields.filter((f) => type && applies(f, type));
  const contact = config.settings?.contact;

  function pick(t) {
    const initial = {};
    for (const f of config.formFields) if (f.prefill && prefill[f.prefill]) initial[f.key] = prefill[f.prefill];
    setAnswers((prev) => ({ ...initial, ...prev }));
    setType(t);
    setFieldErrors({});
    setError("");
  }

  async function submit(e) {
    e.preventDefault();
    setSending(true);
    setError("");
    setFieldErrors({});
    try {
      const body = new FormData();
      const visible = Object.fromEntries(fields.filter((f) => f.type !== "files").map((f) => [f.key, answers[f.key] ?? ""]));
      body.append("data", JSON.stringify({ typeId: type.id, fields: visible }));
      for (const f of fields.filter((x) => x.type === "files")) {
        for (const file of files[f.key] ?? []) body.append(f.key, file);
      }
      const { data } = await api.post(`/sectors/${code}/requests`, body);
      setDone(data);
    } catch (err) {
      setError(err.response?.data?.error || "Não foi possível abrir o chamado.");
      setFieldErrors(err.response?.data?.fields ?? {});
      detailsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } finally {
      setSending(false);
    }
  }

  if (done) {
    return (
      <div className="card motion-rise mx-auto w-full max-w-md space-y-5 p-8 lg:col-span-2">
        <div className="space-y-3 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-400"><CheckCircle2 size={28} /></div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Chamado aberto!</h2>
            <p className="mt-1 font-mono text-sm text-brand-600 dark:text-brand-400">{done.number}</p>
          </div>
          <p className="text-sm text-slate-500 dark:text-gray-400">A {config.name} recebeu o seu pedido. Você será avisado a cada atualização.</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="button" className="btn-primary flex-1" onClick={() => nav(sectorPath(code, `/solicitacao/${done.id}`))}>Acompanhar pedido</button>
          <button type="button" className="btn-secondary flex-1" onClick={() => { setDone(null); setType(null); setAnswers({}); setFiles({}); }}>Abrir outro</button>
        </div>
        <Link to={sectorPath(code, "/minhas")} className="block text-center text-sm text-slate-500 hover:text-brand-600 dark:text-gray-400">Ver todos os meus pedidos</Link>
      </div>
    );
  }

  return (
    <>
        <section aria-label="Material" className="card p-6 lg:sticky lg:top-8">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-gray-100">{config.settings?.catalogTitle ?? "Material"}</h2>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Escolha o material. Um pedido por material.</p>
          </div>
          <TypePicker types={config.types} selectedId={type?.id} onSelect={pick} onZoom={setZoom} />
        </section>

        <section ref={detailsRef} aria-label="Detalhes" className="card min-h-[420px] scroll-mt-4 p-6">
          {(config.settings?.notice || contact) && (
            <div className="mb-4 flex items-start gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-800 dark:border-brand-800 dark:bg-brand-900/20 dark:text-brand-200">
              <Info size={16} className="mt-0.5 shrink-0" />
              <div className="space-y-1">
                {config.settings?.notice && <p>{config.settings.notice}</p>}
                {contact && <p className="flex items-center gap-1.5 font-medium"><Phone size={13} /> {contact.label}: {contact.phone}</p>}
              </div>
            </div>
          )}
          {!type ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center text-slate-400 dark:text-gray-600">
              <ArrowLeft size={22} className="rotate-90 opacity-60 lg:rotate-180" />
              <p className="text-sm">Selecione um material para ver os detalhes</p>
            </div>
          ) : (
            <form key={type.id} onSubmit={submit} className="motion-rise space-y-4">
              <div className="flex items-center gap-3">
                {type.photo
                  ? <button type="button" onClick={() => setZoom({ url: type.photo, originalName: type.name })} aria-label="Ampliar foto"><img src={type.photo} alt="" className="h-12 w-16 rounded-lg object-cover" /></button>
                  : <span className="flex h-12 w-16 items-center justify-center rounded-lg bg-slate-100 text-slate-300 dark:bg-gray-800"><ImageOff size={18} /></span>}
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-gray-100">{type.name}</h2>
                  <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">{type.specs || "Preencha os detalhes do pedido"}</p>
                </div>
                {(type.gallery ?? []).map((url) => (
                  <button key={url} type="button" onClick={() => setZoom({ url, originalName: type.name })} className="ml-auto hidden shrink-0 first:ml-0 sm:block" aria-label="Ampliar foto">
                    <img src={url} alt="" className="h-12 w-16 rounded-lg object-cover opacity-90 hover:opacity-100" />
                  </button>
                ))}
              </div>

              <Alert message={error} />

              <div className="grid gap-4 sm:grid-cols-2">
                {fields.map((f) => (
                  <div key={f.key} className={f.type === "textarea" || f.type === "files" ? "sm:col-span-2" : ""}>
                    {f.type === "files"
                      ? <FilesField field={f} files={files[f.key] ?? []} onChange={(list) => setFiles((p) => ({ ...p, [f.key]: list }))} error={fieldErrors[f.key]} />
                      : <FieldInput field={f} value={answers[f.key]} onChange={(v) => setAnswers((p) => ({ ...p, [f.key]: v }))} error={fieldErrors[f.key]} />}
                  </div>
                ))}
              </div>

              <div className="flex gap-2 pt-1">
                <button type="submit" disabled={sending} className="btn-primary flex-1">
                  {sending ? <><Spinner className="h-4 w-4" /> Enviando...</> : <><CheckCircle2 size={16} /> Abrir chamado</>}
                </button>
              </div>
            </form>
          )}
        </section>

      {zoom && <Lightbox image={zoom} onClose={() => setZoom(null)} />}
    </>
  );
}
