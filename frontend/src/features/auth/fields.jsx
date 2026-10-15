import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

// Campos das telas de acesso: rótulo ligado ao campo (clicar no rótulo foca), mensagem de erro
// ligada por aria-describedby e, na senha, mostrar/ocultar e aviso de Caps Lock.

export function Field({ id, label, optional, error, hint, children }) {
  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
        {optional && <span className="ml-1 font-normal text-slate-400 dark:text-gray-500">(opcional)</span>}
      </label>
      {children}
      {error ? (
        <p id={`${id}-msg`} role="alert" className="mt-1 text-xs text-red-500 dark:text-red-400">{error}</p>
      ) : hint ? (
        <p id={`${id}-msg`} className="mt-1 text-xs text-slate-400 dark:text-gray-500">{hint}</p>
      ) : null}
    </div>
  );
}

export const invalidCls = (bad) => (bad ? "border-red-400 focus:border-red-400 focus:ring-red-400/20 dark:border-red-600" : "");

export function PasswordField({ id, label, value, onChange, placeholder, autoComplete = "current-password", autoFocus, error, hint }) {
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  return (
    <Field id={id} label={label} error={error} hint={caps ? "Caps Lock está ligado" : hint}>
      <div className="relative">
        <input
          id={id}
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyUp={(e) => setCaps(!!e.getModifierState?.("CapsLock"))}
          onBlur={() => setCaps(false)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          aria-invalid={!!error}
          aria-describedby={error || hint || caps ? `${id}-msg` : undefined}
          className={`field-input pr-10 ${invalidCls(!!error)}`}
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? "Ocultar senha" : "Mostrar senha"}
          aria-pressed={show}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:text-slate-600 dark:hover:text-gray-300"
        >
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </Field>
  );
}
