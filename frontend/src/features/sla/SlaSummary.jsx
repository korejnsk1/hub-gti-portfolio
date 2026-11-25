import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Clock, Settings2 } from "lucide-react";
import { api } from "../../lib/api";
import { slaSummary } from "./slaText";

// Resumo só de leitura do SLA de uma categoria ou subcategoria (tela de Categorias), com o atalho para onde ele se
// edita: Config › SLA › Por categoria, já filtrado. `perSub`: categoria com subcategorias, em que a meta padrão vem da
// prioridade de cada uma. `newTab`: dentro de um modal com edição aberta, para não perder o que foi digitado.

export default function SlaSummary({ category, subcategory = null, priority, perSub = false, newTab = false }) {
  const [policy, setPolicy] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stale = false;
    api.get("/sla/policy")
      .then((r) => { if (!stale) setPolicy(r.data.policy); })
      .catch(() => { if (!stale) setFailed(true); });
    return () => { stale = true; };
  }, []);

  const target = subcategory ?? category;
  return (
    <div className="space-y-1.5">
      <p className="field-label flex items-center gap-1.5"><Clock size={12} /> SLA</p>
      <p className="text-sm text-slate-700 dark:text-gray-200">
        {policy ? slaSummary(policy, { category, subcategory, priority, perSub }) : failed ? "Não foi possível carregar o SLA." : "Carregando…"}
      </p>
      {policy && !policy.enabled && <p className="text-xs text-amber-700 dark:text-amber-300">O SLA está desligado: nenhum chamado recebe prazo.</p>}
      <Link
        to={`/painel/sla?tab=categorias&q=${encodeURIComponent(target.name)}`}
        {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
      >
        <Settings2 size={12} /> Editar em Config › SLA{newTab ? " (nova aba)" : ""}
      </Link>
    </div>
  );
}
