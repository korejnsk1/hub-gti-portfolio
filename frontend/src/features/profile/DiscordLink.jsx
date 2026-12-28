import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { Spinner } from "../../components/ui";
import { Bot, Link2, Unlink } from "lucide-react";

// Conta do Discord do usuário, usada nos botões dos avisos ("Assumir"). O vínculo só nasce pelo link que o bot
// manda em particular para quem clicou no Discord (?discord=…): assim a conta é comprovadamente dessa pessoa.
export default function DiscordLink({ token, onDone }) {
  const { user, refreshUser } = useAuth();
  const addToast = useToast();
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!token) return;
    api.get("/auth/discord-link", { params: { token } })
      .then((r) => setPending({ name: r.data.name }))
      .catch((ex) => setErr(ex.response?.data?.error || "Link inválido"));
  }, [token]);

  async function run(call, message) {
    setBusy(true);
    setErr("");
    try {
      await call();
      await refreshUser();
      addToast({ type: "success", message });
      setPending(null);
      onDone?.();
    } catch (ex) {
      setErr(ex.response?.data?.error || "Não foi possível concluir");
    } finally {
      setBusy(false);
    }
  }

  const linked = user?.discord?.linked;
  if (!token && !linked) return null;

  return (
    <div className="card p-5 space-y-3">
      <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 flex items-center gap-2">
        <Bot size={16} /> Discord
      </h2>

      {pending ? (
        <>
          <p className="text-sm text-slate-600 dark:text-gray-300">
            Vincular a conta do Discord <strong>{pending.name || "(sem nome)"}</strong> a você ({user?.name})? Os cliques nos botões dos avisos
            feitos por ela passam a valer como seus no HubGTI.
          </p>
          <div className="flex gap-2">
            <button type="button" disabled={busy} className="btn-primary gap-2 disabled:opacity-40"
              onClick={() => run(() => api.post("/auth/discord-link", { token }), "Discord vinculado. Volte ao Discord e clique de novo.")}>
              {busy ? <Spinner className="h-4 w-4" /> : <Link2 size={16} />} Vincular
            </button>
            <button type="button" disabled={busy} className="btn-secondary" onClick={() => { setPending(null); onDone?.(); }}>Agora não</button>
          </div>
        </>
      ) : linked ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-slate-600 dark:text-gray-300">
            Vinculado a <strong>{user.discord.name || "uma conta do Discord"}</strong>. Os botões dos avisos (como Assumir) agem em seu nome.
          </p>
          <button type="button" disabled={busy} className="btn-secondary gap-2 disabled:opacity-40"
            onClick={() => run(() => api.delete("/auth/discord-link"), "Discord desvinculado.")}>
            {busy ? <Spinner className="h-4 w-4" /> : <Unlink size={16} />} Desvincular
          </button>
        </div>
      ) : null}

      {err && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{err}</p>}
    </div>
  );
}
