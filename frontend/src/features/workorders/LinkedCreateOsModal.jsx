import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import CreateOsModal from "./CreateOsModal";

// Criar uma OS já vinculada a um chamado, com o formulário completo da tela de OS (ativos, itens do
// estoque, unidade…). `stepKey` ("recolhimento" | "manutencao" | "entrega", etapa da barra de OS) já deixa
// escolhido o tipo daquela etapa; dá para trocar no formulário.

const plain = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

// Tipo para a etapa: o de nome exato da etapa, senão o primeiro que começa pelo nome dela
export function tipoForStep(types, stepKey) {
  const exact = { recolhimento: "recolhimento de equipamento", manutencao: "manutencao", entrega: "entrega" }[stepKey];
  return types.find((t) => plain(t.name) === exact) ?? types.find((t) => plain(t.name).startsWith(stepKey)) ?? null;
}

export default function LinkedCreateOsModal({ ticketId, stepKey = null, onClose, onCreate }) {
  const [types, setTypes] = useState(null);
  const [units, setUnits] = useState([]);

  useEffect(() => {
    Promise.all([api.get("/work-order-types"), api.get("/units")])
      .then(([t, u]) => { setTypes(t.data); setUnits(u.data); })
      .catch(() => setTypes([]));
  }, []);

  if (!types || types.length === 0) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={onClose}>
        {types ? <div className="card p-6 text-sm text-slate-600 dark:text-gray-300">Nenhum tipo de OS disponível.</div> : <Spinner className="h-6 w-6" />}
      </div>
    );
  }
  const preTipoId = stepKey ? tipoForStep(types, stepKey)?.id ?? null : null;
  return <CreateOsModal types={types} units={units} preTicketId={ticketId} preTipoId={preTipoId} onClose={onClose} onCreate={onCreate} />;
}
