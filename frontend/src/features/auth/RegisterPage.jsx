import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, CheckCircle2, UserPlus } from "lucide-react";
import { api } from "../../lib/api";
import { stripCpf } from "../../lib/cpf";
import { Alert, Spinner } from "../../components/ui";
import AuthShell from "./AuthShell";
import { phoneDigits } from "./masks";
import { STEPS, StepAcesso, StepPessoa, StepTrabalho, Stepper, stepIsValid } from "./RegisterSteps";

// Cadastro em três etapas (você · trabalho · acesso). Voltar não perde nada; avançar só libera
// quando a etapa está válida. O envio é o mesmo de antes: POST /auth/register.

const EMPTY = {
  name: "", cpf: "", matricula: "", prefixo: "",
  departmentId: null, email: "", telefone: "", isChefe: false,
  password: "", confirm: "", termoLido: false, declaracao1: false, declaracao2: false,
};

const TITLES = [
  ["Criar conta", "Comece pelos seus dados pessoais."],
  ["Onde você trabalha", "Usamos estes dados para encaminhar seus chamados."],
  ["Acesso e termo", "Defina sua senha e aceite o termo de responsabilidade."],
];

export default function RegisterPage() {
  const nav = useNavigate();
  const [f, setF] = useState(EMPTY);
  const [step, setStep] = useState(0);
  const [maxStep, setMaxStep] = useState(0);
  const [departments, setDepartments] = useState([]);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => { api.get("/departments").then(({ data }) => setDepartments(data)).catch(() => {}); }, []);

  const set = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
  const last = step === STEPS.length - 1;
  const firstBad = STEPS.findIndex((_, i) => !stepIsValid(i, f));
  // Na última etapa vale o formulário todo: dá para voltar e invalidar uma etapa anterior
  const valid = last ? firstBad === -1 : stepIsValid(step, f);

  function go(i) { setErr(""); setStep(i); setMaxStep((m) => Math.max(m, i)); }

  async function submit(e) {
    e.preventDefault();
    if (!valid) return;
    if (!last) return go(step + 1);
    setLoading(true);
    setErr("");
    try {
      await api.post("/auth/register", {
        name: f.name.trim(),
        cpf: stripCpf(f.cpf),
        matricula: f.matricula.trim() || null,
        prefixo: f.prefixo,
        departmentId: f.departmentId,
        email: f.email.trim() || null,
        telefone: phoneDigits(f.telefone) || null,
        isChefe: f.isChefe,
        password: f.password,
      });
      setDone(true);
    } catch (ex) {
      setErr(ex.response?.data?.error || "Erro ao criar conta. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <AuthShell title="Conta criada!" subtitle="Tudo certo — você já pode entrar.">
        <div className="card space-y-4 p-6">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-400"><CheckCircle2 size={22} /></span>
          <p className="text-sm text-slate-600 dark:text-gray-300">Sua conta foi criada com sucesso. Use seu CPF e a senha que acabou de definir.</p>
          <button type="button" onClick={() => nav("/")} className="btn-primary w-full">Ir para o login</button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      wide
      title={TITLES[step][0]}
      subtitle={TITLES[step][1]}
      footer={<p className="text-center text-sm text-slate-500 dark:text-gray-400">Já tem conta? <Link to="/" className="font-medium text-brand-600 hover:underline dark:text-brand-400">Entrar</Link></p>}
    >
      <Stepper step={step} maxStep={maxStep} onGo={go} />
      <form onSubmit={submit} className="card space-y-5 p-6" noValidate>
        <div key={step} className="motion-rise">
          {step === 0 && <StepPessoa f={f} set={set} />}
          {step === 1 && <StepTrabalho f={f} set={set} departments={departments} />}
          {step === 2 && <StepAcesso f={f} set={set} />}
        </div>

        <Alert message={err} />
        {last && firstBad !== -1 && firstBad < step && (
          <p role="status" className="text-xs text-amber-600 dark:text-amber-400">
            Faltam dados na etapa “{STEPS[firstBad].label}”. <button type="button" onClick={() => go(firstBad)} className="font-medium underline">Revisar</button>
          </p>
        )}

        <div className="flex items-center justify-between gap-3">
          {step > 0 ? (
            <button type="button" onClick={() => go(step - 1)} className="btn-secondary px-4 py-2.5"><ArrowLeft size={15} /> Voltar</button>
          ) : (
            <Link to="/" className="btn-secondary px-4 py-2.5"><ArrowLeft size={15} /> Cancelar</Link>
          )}
          <button type="submit" disabled={!valid || loading} className="btn-primary px-5 py-2.5">
            {loading ? <Spinner className="h-4 w-4" /> : last ? <UserPlus size={16} /> : null}
            {last ? (loading ? "Criando conta..." : "Criar conta") : <>Continuar <ArrowRight size={15} /></>}
          </button>
        </div>
      </form>
    </AuthShell>
  );
}
