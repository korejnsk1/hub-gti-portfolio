import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowLeft, BookOpen, CheckCircle2, Clock, Info, MessageSquare, Moon, PlusCircle, Search, Sun } from "lucide-react";
import { api } from "../../lib/api";
import { useTheme } from "../../context/ThemeContext";
import { DEFAULT_EMERGENCY, DEFAULT_TIPS, SECTIONS, STATUS_STEPS } from "./content";

// Manual do usuário: índice fixo ao lado (em telas largas) que acompanha a rolagem, seções curtas
// e as etapas do atendimento em linha do tempo. As dicas e o aviso de emergência vêm da
// configuração do sistema, com texto padrão se ela não responder.

function Section({ id, icon: Icon, title, children }) {
  return (
    <section id={id} aria-labelledby={`${id}-t`} className="scroll-mt-24 space-y-4">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/20 dark:text-brand-400"><Icon size={16} /></span>
        <h2 id={`${id}-t`} className="text-base font-bold text-slate-800 dark:text-gray-100">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Hl({ children }) {
  return <span className="font-medium text-brand-600 dark:text-brand-400">{children}</span>;
}

function Step({ n, last, title, children }) {
  return (
    <li className="flex gap-4">
      <div className="flex flex-col items-center">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">{n}</span>
        {!last && <span className="mt-1 w-0.5 flex-1 bg-slate-200 dark:bg-gray-700" />}
      </div>
      <div className={`min-w-0 flex-1 ${last ? "" : "pb-6"}`}>
        <p className="mb-1 font-semibold text-slate-800 dark:text-gray-100">{title}</p>
        <div className="text-sm leading-relaxed text-slate-600 dark:text-gray-400">{children}</div>
      </div>
    </li>
  );
}

function useActiveSection() {
  const [active, setActive] = useState(SECTIONS[0].id);
  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean);
    if (!els.length) return undefined;
    const obs = new IntersectionObserver((entries) => {
      const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (visible) setActive(visible.target.id);
    }, { rootMargin: "-20% 0px -65% 0px" });
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, []);
  return [active, setActive];
}

export default function ManualPage() {
  const { dark, toggle } = useTheme();
  const [emergency, setEmergency] = useState(DEFAULT_EMERGENCY);
  const [tips, setTips] = useState(DEFAULT_TIPS);
  const [active, setActive] = useActiveSection();

  useEffect(() => {
    api.get("/config").then((r) => {
      if (r.data.emergencyContact) setEmergency(r.data.emergencyContact);
      const parsed = (r.data.manualTips || "").split("\n").map((l) => l.trim()).filter(Boolean);
      if (parsed.length > 0) setTips(parsed);
    }).catch(() => {});
  }, []);

  function goTo(e, id) {
    e.preventDefault();
    setActive(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const navLink = (s, cls) => (
    <a
      key={s.id}
      href={`#${s.id}`}
      onClick={(e) => goTo(e, s.id)}
      aria-current={active === s.id ? "true" : undefined}
      className={`${cls} ${active === s.id ? "bg-brand-50 font-medium text-brand-700 dark:bg-brand-900/20 dark:text-brand-300" : "text-slate-500 hover:bg-slate-100 dark:text-gray-400 dark:hover:bg-gray-800"}`}
    >
      <s.icon size={14} className="shrink-0" /> {s.label}
    </a>
  );

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-gray-800 dark:bg-gray-900/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/" className="flex items-center gap-1.5 text-sm text-slate-500 transition hover:text-brand-600 dark:text-gray-400 dark:hover:text-brand-400">
            <ArrowLeft size={15} /> Início
          </Link>
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-gray-100">
            <BookOpen size={16} className="text-brand-600" /> Manual do Usuário
          </div>
          <button type="button" onClick={toggle} aria-label={dark ? "Ativar modo claro" : "Ativar modo escuro"} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:text-gray-500 dark:hover:bg-gray-800 dark:hover:text-gray-200">
            {dark ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        </div>
        <nav aria-label="Seções do manual" className="flex gap-1 overflow-x-auto border-t border-slate-100 px-3 py-2 dark:border-gray-800 lg:hidden">
          {SECTIONS.map((s) => navLink(s, "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs transition"))}
        </nav>
      </header>

      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <nav aria-label="Seções do manual" className="sticky top-24 space-y-1">
            <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-gray-500">Neste manual</p>
            {SECTIONS.map((s) => navLink(s, "flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition"))}
            <Link to="/novo-chamado" className="btn-primary mt-4 w-full text-xs"><PlusCircle size={14} /> Abrir um chamado</Link>
          </nav>
        </aside>

        <main className="motion-stagger min-w-0 max-w-3xl space-y-12">
          <div className="rounded-2xl bg-navy px-6 py-6 text-white">
            <h1 className="text-xl font-bold leading-snug">Bem-vindo ao HUB GTI</h1>
            <p className="mt-1.5 text-sm leading-relaxed text-blue-100">
              Este manual explica como abrir um chamado de suporte técnico, acompanhar o atendimento e o que esperar em cada etapa.
            </p>
          </div>

          <Section id="abrir" icon={PlusCircle} title="Como abrir um chamado">
            <ol className="card p-5">
              <Step n={1} title="Faça login na página inicial">
                Acesse o sistema com seu CPF e senha. Caso ainda não tenha conta, clique em <Hl>“Primeiro acesso? Criar conta”</Hl> e preencha o cadastro.
              </Step>
              <Step n={2} title="Clique em “Abrir novo chamado”">
                Na página inicial, clique no botão <Hl>Abrir novo chamado</Hl>. Você será direcionado para o formulário de solicitação.
              </Step>
              <Step n={3} title="Escolha a categoria do problema">
                Selecione a categoria que melhor descreve o seu problema: <strong>Hardware</strong>, <strong>Rede</strong>, <strong>Acesso/Senha</strong>, <strong>Impressora</strong>, <strong>SIGED</strong>, entre outras. Em seguida, escolha a subcategoria mais específica.
              </Step>
              <Step n={4} title="Preencha os detalhes">
                Dependendo da categoria escolhida, alguns campos extras serão solicitados (como nome da impressora, localização, CPF, etc.). Preencha com atenção — informações completas agilizam o atendimento.
              </Step>
              <Step n={5} last title="Envie o chamado e guarde o link de acompanhamento">
                Clique em <Hl>Abrir chamado</Hl>. Um número de protocolo será gerado no formato{" "}
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs dark:bg-gray-800">AAAAMMDD-XXXX</span>, mas o que importa guardar é o <strong>link</strong> mostrado na tela de confirmação — é ele que dá acesso ao acompanhamento, não o número sozinho.
              </Step>
            </ol>
          </Section>

          <Section id="acompanhar" icon={Search} title="Como acompanhar seu chamado">
            <div className="card divide-y divide-slate-100 dark:divide-gray-700/60">
              <div className="flex gap-3 p-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-sm font-bold text-brand-600 dark:bg-brand-900/20 dark:text-brand-400">A</span>
                <div>
                  <p className="text-sm font-semibold text-slate-700 dark:text-gray-200">Pelos seus chamados (logado)</p>
                  <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Todos os seus chamados aparecem em <strong>“Meus chamados”</strong> logo após o login. Clique em qualquer um para ver os detalhes e o status atual.</p>
                </div>
              </div>
              <div className="flex gap-3 p-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-sm font-bold text-slate-600 dark:bg-gray-800 dark:text-gray-400">B</span>
                <div>
                  <p className="text-sm font-semibold text-slate-700 dark:text-gray-200">Pelo link de acompanhamento (sem login)</p>
                  <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Use o link mostrado na tela de confirmação ao abrir o chamado — ele leva direto ao acompanhamento, sem precisar fazer login. O número do protocolo sozinho não funciona para isso, por segurança: qualquer pessoa poderia adivinhá-lo.</p>
                </div>
              </div>
              <div className="flex gap-3 p-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-900/20 dark:text-emerald-400"><MessageSquare size={14} /></span>
                <div>
                  <p className="text-sm font-semibold text-slate-700 dark:text-gray-200">Chat com o técnico</p>
                  <p className="mt-0.5 text-sm text-slate-500 dark:text-gray-400">Na página de acompanhamento, você pode trocar mensagens diretamente com o técnico responsável pelo atendimento.</p>
                </div>
              </div>
            </div>
          </Section>

          <Section id="status" icon={Clock} title="O que significa cada status?">
            <ol className="card grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-5">
              {STATUS_STEPS.map(({ icon: Icon, tone, label, desc }, i) => (
                <li key={label} className="flex gap-3 lg:flex-col lg:gap-2">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone}`}><Icon size={16} /></span>
                  <div>
                    <p className="text-sm font-semibold text-slate-700 dark:text-gray-200"><span className="mr-1 text-xs font-normal text-slate-400">{i + 1}.</span>{label}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-gray-400">{desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Section>

          <Section id="dicas" icon={Info} title="Dicas para um atendimento mais rápido">
            <ul className="card space-y-3 p-5">
              {tips.map((tip, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-500" />
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-gray-400">{tip}</p>
                </li>
              ))}
            </ul>
          </Section>

          <section id="emergencias" aria-label="Emergências" className="scroll-mt-24">
            <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 dark:border-amber-700/50 dark:bg-amber-900/15">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <p className="text-sm leading-relaxed text-amber-800 dark:text-amber-300"><strong>Emergências:</strong> {emergency}</p>
            </div>
          </section>

          <div className="flex justify-center pb-6">
            <Link to="/novo-chamado" className="btn-primary"><PlusCircle size={16} /> Abrir um chamado agora</Link>
          </div>
        </main>
      </div>
    </div>
  );
}
