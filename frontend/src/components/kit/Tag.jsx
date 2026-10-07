// Etiqueta neutra e discreta (cinza), para informações secundárias como "há 3 dias".
export default function Tag({ children, title, className = "" }) {
  return (
    <span
      title={title}
      className={`inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-medium leading-4 text-slate-600 dark:bg-gray-700/50 dark:text-gray-300 ${className}`}
    >
      {children}
    </span>
  );
}
