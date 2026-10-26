import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";
import { Spinner } from "../components/ui";
import LoginScreen from "../features/auth/LoginScreen";
import { landingPath } from "../features/sector/sectorUtils";

// Página inicial: quem não entrou vê a tela de login; quem já entrou é levado à sua página principal
// (homePath: painel do módulo para quem é de um módulo, painel da GTI para a equipe, os próprios
// chamados para os demais), ou à troca de senha, se for obrigatória.

export default function HomePage() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { user, loading } = useAuth();
  const [notice, setNotice] = useState("");
  const next = params.get("next");

  useEffect(() => {
    api.get("/config").then((r) => setNotice(r.data.homeAlertMessage || "")).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    if (user.mustChangePassword) { nav("/trocar-senha", { replace: true }); return; }
    nav(landingPath(user, next), { replace: true });
  }, [user]);

  if (loading || user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas dark:bg-gray-950">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }
  return <LoginScreen notice={notice} />;
}
