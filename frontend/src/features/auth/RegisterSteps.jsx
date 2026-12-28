import { useEffect, useRef } from "react";
import { AlertTriangle, Check, ChevronDown, Shield } from "lucide-react";
import { isValidCpf, maskCpf } from "../../lib/cpf";
import DeptSelect from "./DeptSelect";
import { Field, PasswordField, invalidCls } from "./fields";
import { isValidEmail, isValidPhone, maskPhone } from "./masks";

// As três etapas do cadastro. Cada uma recebe o formulário inteiro (`f`) e `set(campo)(valor)`.

export const PREFIXOS = [
  { value: "GOVERNO", label: "Servidor do Governo" },
  { value: "TERCEIRIZADO", label: "Terceirizado" },
  { value: "ESTAGIARIO", label: "Estagiário" },
];

export const STEPS = [
  { key: "pessoa", label: "Identificação" },
  { key: "trabalho", label: "Setor e contato" },
  { key: "acesso", label: "Senha e termo" },
];

export function stepIsValid(step, f) {
  if (step === 0) return f.name.trim().length >= 3 && isValidCpf(f.cpf) && !!f.prefixo;
  if (step === 1) return !!f.departmentId && isValidEmail(f.email) && isValidPhone(f.telefone);
  return f.password.length >= 6 && f.password === f.confirm && f.termoLido && f.declaracao1 && f.declaracao2;
}

// Indicador das etapas, no alto do cartão: círculos ligados por uma linha, nome embaixo de cada um.
// Dá para voltar a uma etapa já visitada clicando nela.
export function Stepper({ step, maxStep, onGo }) {
  return (
    <ol className="mb-6 grid grid-cols-3" aria-label="Etapas do cadastro">
      {STEPS.map((s, i) => {
        const done = i < step;
        const current = i === step;
        const reachable = i <= maxStep && !current;
        return (
          <li key={s.key} className="relative flex justify-center">
            {i < STEPS.length - 1 && (
              <span aria-hidden="true" className={`absolute left-1/2 top-3.5 h-0.5 w-full ${done ? "bg-emerald-400" : "bg-slate-200 dark:bg-gray-700"}`} />
            )}
            <button
              type="button"
              disabled={!reachable}
              onClick={() => onGo(i)}
              aria-current={current ? "step" : undefined}
              className="relative flex flex-col items-center gap-1.5 px-1 disabled:cursor-default"
            >
              <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ring-4 ring-white transition dark:ring-[#151925] ${
                current ? "bg-brand-600 text-white" : done ? "bg-emerald-500 text-white" : "bg-slate-200 text-slate-500 dark:bg-gray-800 dark:text-gray-500"
              }`}>
                {done ? <Check size={14} /> : i + 1}
              </span>
              <span className={`text-center text-xs font-medium leading-tight ${current ? "text-slate-900 dark:text-gray-100" : "text-slate-400 dark:text-gray-500"}`}>{s.label}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function StepPessoa({ f, set }) {
  const cpfBad = f.cpf.length >= 14 && !isValidCpf(f.cpf);
  return (
    <div className="space-y-4">
      <Field id="rg-name" label="Nome completo">
        <input id="rg-name" className="field-input" autoComplete="name" placeholder="Seu nome completo" value={f.name} onChange={(e) => set("name")(e.target.value)} autoFocus />
      </Field>
      <Field id="rg-cpf" label="CPF" error={cpfBad ? "CPF inválido" : ""}>
        <input id="rg-cpf" inputMode="numeric" maxLength={14} placeholder="000.000.000-00" className={`field-input ${invalidCls(cpfBad)}`} value={f.cpf} onChange={(e) => set("cpf")(maskCpf(e.target.value))} />
      </Field>
      <Field id="rg-mat" label="Matrícula" optional>
        <input id="rg-mat" className="field-input" placeholder="Número de matrícula funcional" value={f.matricula} onChange={(e) => set("matricula")(e.target.value)} />
      </Field>
      <fieldset>
        <legend className="field-label">Vínculo funcional</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {PREFIXOS.map((p) => (
            <label key={p.value} className={`flex cursor-pointer select-none items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
              f.prefixo === p.value
                ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/20 dark:text-brand-400"
                : "border-line bg-white text-slate-700 hover:border-brand-300 dark:bg-gray-800 dark:text-gray-300"
            }`}>
              <input type="radio" name="prefixo" value={p.value} checked={f.prefixo === p.value} onChange={() => { set("prefixo")(p.value); if (p.value !== "GOVERNO") set("isChefe")(false); }} className="sr-only" />
              <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${f.prefixo === p.value ? "border-brand-500" : "border-line-strong"}`}>
                {f.prefixo === p.value && <span className="block h-2 w-2 rounded-full bg-brand-500" />}
              </span>
              {p.label}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

export function StepTrabalho({ f, set, departments }) {
  const emailBad = !!f.email && !isValidEmail(f.email);
  const phoneBad = !!f.telefone && f.telefone.replace(/\D/g, "").length >= 10 && !isValidPhone(f.telefone);
  return (
    <div className="space-y-4">
      <Field id="rg-dept" label="Setor">
        <DeptSelect id="rg-dept" value={f.departmentId} onChange={set("departmentId")} departments={departments} />
      </Field>
      <Field id="rg-email" label="E-mail" error={emailBad ? "E-mail inválido" : ""}>
        <input id="rg-email" type="email" autoComplete="email" placeholder="seu@email.gov.br" className={`field-input ${invalidCls(emailBad)}`} value={f.email} onChange={(e) => set("email")(e.target.value)} autoFocus />
      </Field>
      <Field id="rg-tel" label="Telefone para contato" error={phoneBad ? "Telefone inválido" : ""} hint="Usado pela GTI para falar com você.">
        <input id="rg-tel" type="tel" inputMode="numeric" autoComplete="tel" placeholder="(92) 99999-9999" className={`field-input ${invalidCls(phoneBad)}`} value={f.telefone} onChange={(e) => set("telefone")(maskPhone(e.target.value))} />
      </Field>
      {f.prefixo === "GOVERNO" && (
        <div className="rounded-xl border border-line p-3">
          <label className="flex cursor-pointer select-none items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-gray-200">
            <input type="checkbox" className="h-4 w-4 rounded accent-amber-500" checked={f.isChefe} onChange={(e) => set("isChefe")(e.target.checked)} />
            <Shield size={16} className="text-amber-500" /> Sou Chefe de Setor
          </label>
          {f.isChefe && (
            <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-400">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              Esta informação está sujeita a verificação e validação. Declarações incorretas podem causar problemas no seu acesso ao sistema.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function StepAcesso({ f, set }) {
  const sentinel = useRef(null);

  // Considera o termo "lido" quando o usuário rola a página até depois do documento
  useEffect(() => {
    if (f.termoLido || !sentinel.current) return undefined;
    const obs = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) set("termoLido")(true); }, { threshold: 0.5 });
    obs.observe(sentinel.current);
    return () => obs.disconnect();
  }, [f.termoLido]);

  const mismatch = !!f.confirm && f.password !== f.confirm;
  return (
    <div className="space-y-5">
      <div className="space-y-4">
        <PasswordField id="rg-pass" label="Senha" value={f.password} onChange={set("password")} placeholder="Mínimo 6 caracteres" autoComplete="new-password" autoFocus />
        <PasswordField id="rg-confirm" label="Confirmar senha" value={f.confirm} onChange={set("confirm")} placeholder="Repita a senha" autoComplete="new-password" error={mismatch ? "As senhas não coincidem" : ""} />
      </div>

      <div className="space-y-3 border-t border-line-soft pt-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-slate-700 dark:text-gray-200">Termo de Responsabilidade</p>
          <span className={`flex items-center gap-1 text-xs font-medium ${f.termoLido ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
            {f.termoLido ? <><Check size={12} /> Lido</> : <><ChevronDown size={12} className="animate-bounce" /> Role até o final</>}
          </span>
        </div>
        <div className="max-h-[420px] space-y-2 overflow-y-auto rounded-xl border border-line p-4 text-xs leading-relaxed text-slate-600 dark:text-gray-300">
          <p>Os recursos de tecnologia da informação do órgão (computadores, rede, sistemas e contas de acesso) destinam-se exclusivamente às atividades funcionais.</p>
          <p>O acesso é pessoal e intransferível. A senha não deve ser compartilhada, e qualquer suspeita de uso indevido deve ser comunicada à GTI.</p>
          <p>Informações a que o usuário tiver acesso em razão das suas atividades são sigilosas e não podem ser divulgadas sem autorização.</p>
          <p>Os acessos podem ser registrados e auditados para fins de segurança da informação.</p>
        </div>
        <div ref={sentinel} className="h-1" aria-hidden="true" />

        <div className={`space-y-3 transition-opacity duration-200 ${f.termoLido ? "opacity-100" : "pointer-events-none select-none opacity-40"}`}>
          <label className="flex cursor-pointer items-start gap-2.5">
            <input type="checkbox" disabled={!f.termoLido} className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded accent-brand-600" checked={f.declaracao1} onChange={(e) => set("declaracao1")(e.target.checked)} />
            <span className="text-xs leading-relaxed text-slate-600 dark:text-gray-400">
              Declaro que li integralmente o Termo de Responsabilidade, Sigilo, Confidencialidade e Uso dos Recursos de Tecnologia da Informação do órgão e concordo com todas as suas disposições.
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-2.5">
            <input type="checkbox" disabled={!f.termoLido} className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded accent-brand-600" checked={f.declaracao2} onChange={(e) => set("declaracao2")(e.target.checked)} />
            <span className="text-xs leading-relaxed text-slate-600 dark:text-gray-400">
              Declaro estar ciente de que meus acessos poderão ser registrados e auditados pela GTI para fins de segurança da informação e conformidade institucional.
            </span>
          </label>
        </div>
      </div>
    </div>
  );
}
