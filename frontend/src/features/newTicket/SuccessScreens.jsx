import { useState } from "react";
import { Link } from "react-router-dom";
import { copyText } from "../../lib/clipboard";
import { ArrowRight, CheckCircle2, MonitorSmartphone, Copy, Check as CheckIcon, Printer, ShieldCheck, ChevronRight } from "lucide-react";
import { PRINTER_COUNTER_MODELS } from "./forms";

// ── Tela: chamado de impressão via WhatsApp aberto ────────────────────────────
export function WhatsappPrintSuccessScreen({ ticketNumber, trackToken, wppPhone, userName }) {
  const msg = `Olá! Sou *${userName}*, protocolo do chamado: *${ticketNumber}*. Segue o arquivo solicitado para impressão.`;
  const wppUrl = wppPhone
    ? `https://wa.me/${wppPhone}?text=${encodeURIComponent(msg)}`
    : null;

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950 flex items-center justify-center p-4">
      <div className="card w-full max-w-md p-8 space-y-5">

        <div className="text-center space-y-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 mx-auto">
            <CheckCircle2 size={28} />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Chamado aberto!</h2>
            <p className="font-mono text-sm text-brand-600 dark:text-brand-400 mt-1">{ticketNumber}</p>
          </div>
        </div>

        {/* Instrução */}
        <div className="rounded-xl border border-green-200 dark:border-green-700/60 bg-green-50 dark:bg-green-900/15 p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-green-800 dark:text-green-300">
            <span className="text-base leading-none">📲</span> Agora envie o arquivo pelo WhatsApp
          </div>
          <p className="text-xs text-green-700 dark:text-green-400 leading-relaxed">
            Clique no botão abaixo. O WhatsApp abrirá com a mensagem já preenchida —
            basta <strong>anexar o arquivo</strong> e enviar.
          </p>

          {/* Preview da mensagem */}
          <div className="rounded-lg bg-white dark:bg-gray-800 border border-green-200 dark:border-green-700/40 px-3 py-2.5">
            <p className="text-[10px] text-green-600 dark:text-green-400 font-semibold mb-1 uppercase tracking-wide">Mensagem que será enviada</p>
            <p className="text-xs text-slate-700 dark:text-gray-200 leading-relaxed">
              Olá! Sou <strong>{userName}</strong>, protocolo do chamado:{" "}
              <strong className="font-mono">{ticketNumber}</strong>. Segue o arquivo solicitado para impressão.
            </p>
          </div>

          {wppUrl ? (
            <a
              href={wppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 w-full rounded-xl bg-green-500 hover:bg-green-600 active:bg-green-700 text-white font-semibold py-3 text-sm transition"
            >
              <span className="text-lg leading-none">💬</span> Abrir WhatsApp e enviar arquivo
            </a>
          ) : (
            <p className="text-xs text-amber-700 dark:text-amber-400 italic text-center">
              Número de WhatsApp não configurado. Contate a GTI diretamente.
            </p>
          )}
        </div>

        <Link to={`/acompanhar/${ticketNumber}/${trackToken}`} className="block text-center text-sm text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200 transition">
          Acompanhar chamado
        </Link>
        <Link to="/" className="block text-center text-sm text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-gray-300 transition">
          Voltar ao início
        </Link>
      </div>
    </div>
  );
}

// ── Tela: chamado de impressora aberto — enviar screenshot do contador ────────
export function PrinterCounterSuccessScreen({ ticketNumber, trackToken, printerModel, subcategoryCode }) {
  const model      = PRINTER_COUNTER_MODELS.find((m) => m.id === printerModel);
  const supplyWord = subcategoryCode === "PRINTER_TONER" ? "toners" : "resmas de papel";

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950 flex items-center justify-center p-4">
      <div className="card w-full max-w-md p-8 space-y-5">

        {/* Cabeçalho */}
        <div className="text-center space-y-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 mx-auto">
            <CheckCircle2 size={28} />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Chamado aberto!</h2>
            <p className="font-mono text-sm text-brand-600 dark:text-brand-400 mt-1">{ticketNumber}</p>
          </div>
        </div>

        {/* Instruções do modelo selecionado */}
        {model && (
          <div className="rounded-xl border border-blue-200 dark:border-blue-700/60 bg-blue-50 dark:bg-blue-900/15 px-4 py-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-blue-800 dark:text-blue-300">
              <Printer size={15} />
              Imprima o contador agora — {model.label}
            </div>
            <p className="text-xs text-blue-700 dark:text-blue-400">No painel da impressora, navegue pelo menu:</p>
            <div className="flex flex-wrap items-center gap-1">
              {model.steps.map((step, i) => (
                <span key={i} className="flex items-center gap-1">
                  <span className="rounded-md bg-blue-100 dark:bg-blue-800/50 px-2 py-0.5 text-xs font-semibold text-blue-800 dark:text-blue-200 whitespace-nowrap">
                    {step}
                  </span>
                  {i < model.steps.length - 1 && (
                    <ChevronRight size={12} className="text-blue-400 shrink-0" />
                  )}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Instrução de envio do screenshot */}
        <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 px-4 py-3 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
          <span className="text-base shrink-0 mt-0.5">📸</span>
          <span>
            Tire um <strong>screenshot do relatório de contador</strong> e envie pelo chat do chamado.
            Isso nos permite solicitar a quantidade certa de <strong>{supplyWord}</strong> à empresa responsável.
          </span>
        </div>

        <Link to={`/acompanhar/${ticketNumber}/${trackToken}`} className="btn-primary w-full justify-center">
          Ir para o chat e enviar screenshot <ArrowRight size={16} />
        </Link>
        <Link to="/" className="block text-center text-sm text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200 transition">
          Voltar ao início
        </Link>
      </div>
    </div>
  );
}

// ── Tela: aguardando aprovação do chefe ──────────────────────────────────────
export function ApprovalPendingScreen({ ticketNumber, trackToken }) {
  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950 flex items-center justify-center p-4">
      <div className="card p-8 text-center max-w-sm w-full space-y-4">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 mx-auto">
          <ShieldCheck size={28} />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Solicitação enviada!</h2>
          <p className="font-mono text-sm text-brand-600 dark:text-brand-400 mt-1">{ticketNumber}</p>
          <p className="text-sm text-slate-500 dark:text-gray-400 mt-2">
            Aguardando aprovação do Chefe de Setor. Após a aprovação, a GTI irá processar sua solicitação.
          </p>
        </div>
        <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 px-4 py-3 text-xs text-amber-800 dark:text-amber-300 text-left">
          ⚠️ Você receberá atualização sobre o andamento da sua solicitação.
        </div>
        <Link to={`/acompanhar/${ticketNumber}/${trackToken}`} className="btn-primary w-full justify-center">
          Acompanhar solicitação
        </Link>
        <Link to="/" className="block text-sm text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200 transition">
          Voltar ao início
        </Link>
      </div>
    </div>
  );
}

// ── Remote success ────────────────────────────────────────────────────────────
export function RemoteSuccessScreen({ ticketNumber, trackToken }) {
  const [copied, setCopied] = useState(false);
  async function copyProtocol() {
    if (!(await copyText(ticketNumber))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950 flex items-center justify-center p-4">
      <div className="card w-full max-w-md p-8 space-y-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-cyan-100 dark:bg-cyan-900/40 text-cyan-600 dark:text-cyan-400 mx-auto">
          <MonitorSmartphone size={32} />
        </div>
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-gray-100">Chamado aberto!</h2>
          <p className="text-sm text-slate-500 dark:text-gray-400 mt-1">Atendimento remoto via AnyDesk</p>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-gray-800 border border-slate-200 dark:border-gray-700 px-4 py-3">
          <div className="text-xs text-slate-500 dark:text-gray-400 mb-1">Protocolo</div>
          <div className="flex items-center justify-center gap-2">
            <span className="font-mono font-bold text-slate-800 dark:text-gray-100 text-lg">{ticketNumber}</span>
            <button onClick={copyProtocol}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-brand-600 dark:hover:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/20 transition">
              {copied ? <CheckIcon size={14} className="text-emerald-500" /> : <Copy size={14} />}
            </button>
          </div>
        </div>
        <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 p-4 text-left space-y-2">
          <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300 text-sm">
            <span className="text-lg">🔔</span> Fique de olho no AnyDesk!
          </div>
          <p className="text-xs text-amber-700 dark:text-amber-400 leading-relaxed">
            O técnico vai enviar uma solicitação de conexão em breve. Mantenha o AnyDesk <strong>aberto</strong> e clique em{" "}
            <strong className="text-amber-800 dark:text-amber-300">Aceitar</strong> quando a notificação aparecer.
          </p>
        </div>
        <p className="text-xs text-slate-400 dark:text-gray-500">
          🔒 Apenas aceite conexões de técnicos da GTI/ORGAO que você conheça.
        </p>
        <div className="flex flex-col gap-2">
          <Link to={`/acompanhar/${ticketNumber}/${trackToken}`} className="btn-primary w-full justify-center">
            Acompanhar chamado
          </Link>
          <Link to="/" className="text-sm text-slate-500 dark:text-gray-400 hover:text-slate-700 dark:hover:text-gray-200 transition">
            Voltar ao início
          </Link>
        </div>
      </div>
    </div>
  );
}

// ── Tela padrão: chamado aberto ───────────────────────────────────────────────
// O link de acompanhamento é o que dá acesso (o número sozinho não basta), por isso há o botão de copiar.
function CreatedScreen({ ticketNumber, trackToken }) {
  const [copied, setCopied] = useState(false);
  const path = `/acompanhar/${ticketNumber}/${trackToken}`;
  async function copyLink() {
    if (!(await copyText(`${window.location.origin}${path}`))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4 dark:bg-gray-950">
      <div className="card motion-rise w-full max-w-sm space-y-4 p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-400"><CheckCircle2 size={28} /></div>
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-gray-100">Chamado aberto!</h2>
          <p className="mt-1 font-mono text-sm text-brand-600 dark:text-brand-400">{ticketNumber}</p>
          <p className="mt-2 text-sm text-slate-500 dark:text-gray-400">Guarde este link para acompanhar o andamento — o número sozinho não é suficiente.</p>
        </div>
        <Link to={path} className="btn-primary w-full justify-center">Acompanhar chamado</Link>
        <button type="button" onClick={copyLink} className="btn-secondary w-full">{copied ? <><CheckIcon size={14} className="text-emerald-500" /> Link copiado</> : <><Copy size={14} /> Copiar link de acompanhamento</>}</button>
        <Link to="/" className="block text-sm text-slate-500 transition hover:text-slate-700 dark:text-gray-400 dark:hover:text-gray-200">Voltar ao início</Link>
      </div>
    </div>
  );
}

// Escolhe a tela de sucesso conforme o tipo de chamado que acabou de ser aberto
export default function TicketCreated({ created, userName }) {
  if (created.isWhatsappPrint) return <WhatsappPrintSuccessScreen ticketNumber={created.ticketNumber} trackToken={created.trackToken} wppPhone={created.wppPhone} userName={userName} />;
  if (created.isRemote) return <RemoteSuccessScreen ticketNumber={created.ticketNumber} trackToken={created.trackToken} />;
  if (created.isPrinterCounter) return <PrinterCounterSuccessScreen ticketNumber={created.ticketNumber} trackToken={created.trackToken} printerModel={created.printerModel} subcategoryCode={created.subcategoryCode} />;
  if (created.approvalStatus === "PENDING") return <ApprovalPendingScreen ticketNumber={created.ticketNumber} trackToken={created.trackToken} />;
  return <CreatedScreen ticketNumber={created.ticketNumber} trackToken={created.trackToken} />;
}
