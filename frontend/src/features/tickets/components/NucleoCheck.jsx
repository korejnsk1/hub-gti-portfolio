// Caixinha "Levar para o meu núcleo" / "Transferir para o núcleo do técnico". Só aparece quando muda
// algo: o técnico tem núcleo e ele é diferente do núcleo atual do chamado.
export const nucleoChange = (ticketNucleo, techNucleo) => !!techNucleo && techNucleo !== ticketNucleo;

export default function NucleoCheck({ checked, onChange, label, nucleo, className = "" }) {
  return (
    <label className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs text-slate-600 dark:text-gray-300 ${className}`}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}{nucleo ? ` (${nucleo})` : ""}
    </label>
  );
}
