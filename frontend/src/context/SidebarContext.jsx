import { createContext, useContext, useEffect, useState } from "react";

const COLLAPSE_KEY = "hd_sidebar_collapsed";

const SidebarContext = createContext(null);

export function SidebarProvider({ children }) {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "true");
  // Tela que pede a janela inteira (ex.: mapa de Hosts em tela cheia) esconde a barra lateral; não fica salvo
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, String(collapsed));
  }, [collapsed]);

  return (
    <SidebarContext.Provider value={{ collapsed, toggleCollapsed: () => setCollapsed((c) => !c), hidden, setHidden }}>
      {children}
    </SidebarContext.Provider>
  );
}

export function useSidebar() {
  return useContext(SidebarContext);
}
