import { Outlet, useLocation } from "react-router-dom";
import { Suspense } from "react";
import AppSidebar from "./AppSidebar";
import { useSidebar } from "../context/SidebarContext";
import { PeekProvider } from "../features/peek/PeekContext";
import PeekPanel from "../features/peek/PeekPanel";
import { DockProvider } from "../features/dock/DockContext";
import ChatDock from "../features/dock/ChatDock";
import PhotoTutorial from "../features/profile/PhotoTutorial";
import { useSeason } from "../features/seasonal/useSeason";
import { SeasonSnow } from "../features/seasonal/SeasonalDecor";

function ContentSpinner() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center">
      <div className="animate-spin h-8 w-8 rounded-full border-4 border-brand-600 border-t-transparent" />
    </div>
  );
}

export default function AppLayout() {
  const { collapsed, toggleCollapsed, hidden } = useSidebar();
  const { pathname } = useLocation();
  const { on: festive } = useSeason();

  return (
    <PeekProvider>
      <DockProvider>
        <div className="min-h-screen bg-canvas dark:bg-gray-950">
          {festive && <SeasonSnow full />}
          {!hidden && <AppSidebar collapsed={collapsed} onToggleCollapse={toggleCollapsed} />}
          <div className={`transition-[padding] duration-200 ${hidden ? "" : collapsed ? "md:pl-16" : "md:pl-64"}`}>
            <Suspense fallback={<ContentSpinner />}>
              {/* A página entra com um leve fade + subida a cada troca de rota */}
              <div key={pathname} className="motion-rise">
                <Outlet />
              </div>
            </Suspense>
          </div>
        </div>
        <PeekPanel />
        <ChatDock />
        <PhotoTutorial />
      </DockProvider>
    </PeekProvider>
  );
}
