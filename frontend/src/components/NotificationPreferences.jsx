import { useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { Bell, BellOff } from "lucide-react";

const isStaff = (role) => role === "TECHNICIAN" || role === "ADMIN" || role === "SECTOR_STAFF";

// Cada item só aparece para quem pode receber aquele aviso — evita chave que não faz nada.
const GROUPS = [
  {
    title: "Receber notificações",
    items: [
      {
        key: "newTickets",
        label: "Novos chamados do meu setor",
        description: (u) => (u.role === "SECTOR_STAFF" ? "Aviso quando um novo pedido chega ao seu setor." : "Aviso quando um chamado é aberto no seu núcleo."),
        visible: (u) => isStaff(u.role),
      },
      {
        key: "sla",
        label: "Prazos (SLA)",
        description: (u) => (u.role === "ADMIN"
          ? "Aviso quando um chamado estoura o prazo, e quando um seu está para vencer."
          : "Aviso quando um chamado seu (ou sem técnico no seu núcleo) está para vencer ou estourou o prazo."),
        visible: (u) => u.role === "TECHNICIAN" || u.role === "ADMIN",
      },
      {
        key: "passwordReset",
        label: "Redefinição de senha",
        description: (u) => (u.role === "ADMIN"
          ? "Aviso quando alguém solicita redefinição de senha."
          : "Aviso quando sua senha for redefinida pela equipe da GTI."),
        visible: () => true,
      },
      {
        key: "ticketMessages",
        label: "Interações dos técnicos",
        description: (u) => (isStaff(u.role)
          ? "Aviso quando o solicitante responde em um chamado que você atende."
          : "Aviso quando a equipe técnica responde em um chamado seu."),
        visible: () => true,
      },
      {
        key: "ticketStatus",
        label: "Status dos meus chamados",
        description: () => "Aviso quando um chamado que você abriu muda de status.",
        visible: () => true,
      },
      {
        key: "whatsapp",
        label: "Receber via WhatsApp",
        description: () => "Os mesmos avisos no seu WhatsApp. Passa a valer quando a GTI concluir a integração.",
        visible: () => true,
        channel: true,
        badge: "em breve",
      },
    ],
  },
  {
    title: "Para chefe de setor",
    items: [
      {
        key: "approvals",
        label: "Chamados para aprovar",
        description: () => "Aviso quando um chamado do seu setor precisa da sua aprovação.",
        visible: (u) => u.role === "CHEFE_SETOR" || u.isGtiChief,
      },
    ],
  },
];

function Switch({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
        checked ? "bg-brand-600" : "bg-slate-200 dark:bg-gray-700"
      }`}
    >
      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
        checked ? "translate-x-6" : "translate-x-1"
      }`} />
    </button>
  );
}

export default function NotificationPreferences() {
  const { user, setUser } = useAuth();
  const [saving, setSaving] = useState(null);
  const [err, setErr]       = useState("");

  if (!user) return null;

  const prefs = user.notifications ?? {};
  const groups = GROUPS
    .map((g) => ({ ...g, items: g.items.filter((i) => i.visible(user)) }))
    .filter((g) => g.items.length > 0);

  const blocked = typeof Notification !== "undefined" && Notification.permission !== "granted";

  async function toggle(key) {
    const next = prefs[key] === false;
    setSaving(key);
    setErr("");
    setUser((u) => ({ ...u, notifications: { ...u.notifications, [key]: next } }));
    try {
      const r = await api.patch("/users/me/notifications", { [key]: next });
      setUser((u) => ({ ...u, notifications: r.data }));
    } catch (e) {
      setUser((u) => ({ ...u, notifications: { ...u.notifications, [key]: !next } }));
      setErr(e.response?.data?.error || "Não foi possível salvar a preferência");
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="card p-5 space-y-5">
      <div>
        <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 flex items-center gap-2">
          <Bell size={15} />
          Receber notificações
        </h2>
        <p className="mt-1 text-xs text-slate-400 dark:text-gray-500">
          Vale para os avisos do navegador e para as notificações enviadas quando o HUB GTI está fechado.
        </p>
      </div>

      {blocked && (
        <div className="flex items-start gap-2 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/50 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          <BellOff size={14} className="mt-0.5 shrink-0" />
          <span>
            Este navegador não está autorizado a exibir notificações. Libere a permissão nas configurações do site
            para que as opções abaixo tenham efeito.
          </span>
        </div>
      )}

      {groups.map((group, index) => (
        <div key={group.title} className="space-y-3">
          {index > 0 && (
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-gray-400 pt-1">
              {group.title}
            </h3>
          )}
          {group.items.map((item) => (
            <div
              key={item.key}
              className={`flex items-start justify-between gap-4 ${
                item.channel ? "border-t border-slate-100 dark:border-gray-800 pt-3" : ""
              }`}
            >
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-gray-200">
                  {item.label}
                  {item.badge && (
                    <span className="rounded-md bg-slate-100 dark:bg-gray-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-gray-400">
                      {item.badge}
                    </span>
                  )}
                </p>
                <p className="text-xs text-slate-400 dark:text-gray-500 mt-0.5">{item.description(user)}</p>
              </div>
              <Switch
                checked={prefs[item.key] !== false}
                disabled={saving === item.key}
                onChange={() => toggle(item.key)}
                label={item.label}
              />
            </div>
          ))}
        </div>
      ))}

      {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}
    </div>
  );
}
