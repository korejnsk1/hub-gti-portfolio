import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Home, MessageSquare, X } from "lucide-react";
import { api } from "../lib/api";
import { useSocket, useOnReconnect } from "../context/SocketContext";
import { useAuth } from "../context/AuthContext";
import { useReadWhileViewing } from "../context/NotificationsContext";
import { useServerTick } from "../lib/serverTime";
import { playNewMessage } from "../lib/sounds";
import { Spinner } from "../components/ui";
import { COUNTER_SUBCATEGORY_CODES } from "../features/track/constants";
import FeedbackForm from "../features/track/FeedbackForm";
import TrackChat, { TrackChatLoggedOut } from "../features/track/TrackChat";
import TrackHero from "../features/track/TrackHero";
import { FeedbackSummary, InfoCard } from "../features/track/TrackInfo";
import TrackNotices, { EquipmentChain, EventFields } from "../features/track/TrackNotices";
import backdropClose from "../lib/backdropClose";

// Acompanhamento do chamado para o solicitante (link público com token). A tela só guarda o
// estado e as chamadas à API; cada bloco visual está em features/track. No celular, andamento e
// conversa viram duas abas; no computador ficam lado a lado, com a conversa fixa ao rolar.
// O histórico de mensagens só existe para quem tem sessão ativa (a API também exige login).

export default function TrackPage() {
  const { ticketNumber, token } = useParams();
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState("");
  useServerTick(60000);
  // Abrir o acompanhamento conta como "ler o aviso": as notificações dele no sino ficam como lidas
  useReadWhileViewing(`/meus-chamados?q=${encodeURIComponent(ticketNumber)}`);

  const [config, setConfig] = useState({ feedbackEnabled: false });
  const [messages, setMessages] = useState([]);
  const [lightbox, setLightbox] = useState(null);
  const [hasNewMsg, setHasNewMsg] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [view, setView] = useState("progress"); // só vale no celular: "progress" | "chat"
  const [scrollSignal, setScrollSignal] = useState(0);
  const prevTechCountRef = useRef(0);
  const loadedOnceRef = useRef(false);
  const viewRef = useRef(view);
  const socket = useSocket();
  const { user, loading: authLoading } = useAuth();

  const techMessages = messages.filter((m) => !m.fromUser);
  const isCounter = COUNTER_SUBCATEGORY_CODES.includes(ticket?.subcategoryCode);
  const canReply = ticket?.status !== "CANCELADO" && (isCounter || techMessages.length > 0);

  async function load() {
    try {
      const { data } = await api.get(`/tickets/track/${ticketNumber}/${token}`);
      setTicket(data);
    } catch (e) {
      setError(e.response?.data?.error || "Chamado não encontrado");
    }
  }

  async function loadMessages() {
    try {
      const { data } = await api.get(`/tickets/track/${ticketNumber}/${token}/messages`);
      // Só conta mensagens do técnico: as do próprio solicitante já aparecem na hora do envio
      const techCount = data.filter((m) => !m.fromUser).length;
      const isNewTechMsg = loadedOnceRef.current && techCount > prevTechCountRef.current;
      prevTechCountRef.current = techCount;
      loadedOnceRef.current = true;
      setMessages(data);
      setScrollSignal((n) => n + 1);
      if (isNewTechMsg) {
        setHasNewMsg(true);
        if (viewRef.current !== "chat") setNewCount((n) => n + 1);
        playNewMessage();
        setTimeout(() => setHasNewMsg(false), 8000);
      }
    } catch { /* o próximo ciclo tenta de novo */ }
  }
  const loadRef = useRef(load);
  const loadMessagesRef = useRef(loadMessages);
  loadRef.current = load;
  loadMessagesRef.current = loadMessages;

  useEffect(() => {
    api.get("/config").then((r) => setConfig(r.data));
    load();
    const t = setInterval(() => loadRef.current(), 30000);
    return () => clearInterval(t);
  }, [ticketNumber, token]);

  useEffect(() => {
    if (!user) {
      setMessages([]);
      prevTechCountRef.current = 0;
      loadedOnceRef.current = false;
      return undefined;
    }
    loadMessages();
    const tm = setInterval(() => loadMessagesRef.current(), 15000);
    return () => clearInterval(tm);
  }, [ticketNumber, token, user]);

  // Tempo real: o chamado mudou ou chegou mensagem — atualiza na hora, sem esperar o polling
  useEffect(() => {
    const s = socket?.current;
    if (!s) return undefined;
    const onUpdated = (p) => { if (p?.ticketNumber === ticketNumber) loadRef.current(); };
    const onMessage = (p) => { if (p?.ticketNumber === ticketNumber) loadMessagesRef.current(); };
    s.on("ticket:updated", onUpdated);
    s.on("ticket:message", onMessage);
    return () => { s.off("ticket:updated", onUpdated); s.off("ticket:message", onMessage); };
  }, [socket, ticketNumber]);

  useOnReconnect(() => { loadRef.current(); if (user) loadMessagesRef.current(); });

  // Abre o pop-up de avaliação quando o chamado, ainda não avaliado, é aberto já concluído
  // — ou é concluído enquanto está aberto
  useEffect(() => {
    if (ticket?.status === "COMPLETED" && config.feedbackEnabled && !ticket.hasFeedback) setShowFeedbackModal(true);
  }, [ticket?.status, ticket?.hasFeedback, config.feedbackEnabled]);

  function changeView(next) {
    viewRef.current = next;
    setView(next);
    if (next === "chat") setNewCount(0);
  }

  async function sendMessage(content) {
    const { data } = await api.post(`/tickets/track/${ticketNumber}/${token}/messages`, { content });
    setMessages((prev) => [...prev, data]);
    setScrollSignal((n) => n + 1);
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-950 p-6">
        <div className="card p-8 text-center max-w-sm w-full">
          <div className="text-4xl mb-3">🔍</div>
          <div className="font-semibold text-slate-800 dark:text-gray-100 mb-1">Chamado não encontrado</div>
          <p className="text-sm text-slate-500 dark:text-gray-400 mb-5">{error}</p>
          <Link to="/" className="btn-primary w-full justify-center"><Home size={16} /> Voltar ao início</Link>
        </div>
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-950">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  const canRate = ticket.status === "COMPLETED" && config.feedbackEnabled && !ticket.hasFeedback;
  const tabs = [
    { key: "progress", label: "Andamento" },
    { key: "chat", label: "Mensagens", count: newCount },
  ];

  return (
    <div className="min-h-screen bg-canvas dark:bg-gray-950">
      <header className="flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4 dark:border-gray-700 dark:bg-gray-900">
        <Link to="/" className="flex items-center gap-1.5 text-sm text-slate-500 transition hover:text-slate-700 dark:text-gray-400 dark:hover:text-gray-200">
          <Home size={15} /> Início
        </Link>
        <div className="h-4 w-px bg-slate-200 dark:bg-gray-700" />
        <span className="text-sm text-slate-600 dark:text-gray-300">Acompanhamento do chamado</span>
      </header>

      <main className="grid items-start gap-5 p-4 md:p-6 lg:grid-cols-[minmax(0,1fr)_26rem] xl:grid-cols-[minmax(0,1fr)_30rem]">
        {/* Esquerda: estado, etapas e dados do chamado */}
        <div className="min-w-0 space-y-4">
          <TrackHero ticket={ticket} canRate={canRate} onRate={() => setShowFeedbackModal(true)} />

          {/* Celular: andamento e conversa em abas */}
          <div role="tablist" className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-gray-800 lg:hidden">
            {tabs.map(({ key, label, count }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={view === key}
                onClick={() => changeView(key)}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium transition ${view === key ? "bg-white text-slate-900 shadow-sm dark:bg-gray-700 dark:text-gray-50" : "text-slate-500 dark:text-gray-400"}`}
              >
                {key === "chat" && <MessageSquare size={14} />} {label}
                {count > 0 && <span className="min-w-[1.1rem] rounded-full bg-brand-600 px-1.5 text-center text-[10px] font-semibold leading-4 text-white">{count}</span>}
              </button>
            ))}
          </div>

          <div className={`space-y-4 ${view === "chat" ? "hidden lg:block lg:space-y-4" : ""}`}>
            <TrackNotices ticket={ticket} />
            <InfoCard ticket={ticket} />
            <EventFields fields={ticket.eventFields} typeName={ticket.eventTypeName} />
            <EquipmentChain chain={ticket.osChain} />
            {ticket.hasFeedback && <FeedbackSummary feedback={ticket.feedback} />}
          </div>
        </div>

        {/* Direita: conversa, fixa ao rolar */}
        <div className={`min-w-0 lg:sticky lg:top-4 ${view === "progress" ? "hidden lg:block" : ""}`}>
          {user && (
            <TrackChat
              ticket={ticket}
              messages={messages}
              canReply={canReply}
              isCounter={isCounter}
              hasTechMessage={techMessages.length > 0}
              hasNew={hasNewMsg}
              scrollSignal={`${scrollSignal}-${view}`}
              onSend={sendMessage}
              onLightbox={setLightbox}
            />
          )}
          {!user && !authLoading && <TrackChatLoggedOut />}
        </div>
      </main>

      {lightbox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4" onClick={() => setLightbox(null)}>
          <button className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20" onClick={() => setLightbox(null)} aria-label="Fechar">
            <X size={18} />
          </button>
          <img src={lightbox} alt="imagem ampliada" className="max-h-full max-w-full rounded-lg object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} />
        </div>
      )}

      {showFeedbackModal && !ticket.hasFeedback && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm" {...backdropClose(() => setShowFeedbackModal(false), { keep: true })}>
          <FeedbackForm
            ticketNumber={ticket.ticketNumber}
            token={token}
            onSaved={() => { load(); setShowFeedbackModal(false); }}
            onClose={() => setShowFeedbackModal(false)}
          />
        </div>
      )}
    </div>
  );
}
