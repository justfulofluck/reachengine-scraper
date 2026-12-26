import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AppSidebar } from "@/components/app-sidebar";
import { useGlobalEvents } from "@/hooks/use-wails-events";
import type { View } from "@/lib/navigation";
import { api, onEvent } from "@/lib/wails";
import { CampaignsView } from "@/views/campaigns-view";
import { DashboardView } from "@/views/dashboard-view";
import { JobsView } from "@/views/jobs-view";
import { LoginView } from "@/views/login-view";
import { MailCampaignsView } from "@/views/mail-campaigns-view";
import { MapView } from "@/views/map-view";
import { SettingsView } from "@/views/settings-view";

function Shell({ onLogout }: { onLogout: () => void }) {
  const [view, setView] = useState<View>("dashboard");
  const isMac = useMemo(() => /Mac|iP(hone|ad|od)/.test(navigator.platform), []);

  // Flag the platform so CSS can compensate for macOS traffic lights.
  useEffect(() => {
    return onEvent("updater:status", (data: unknown) => {
      const s = data as { status?: string; version?: string; manual?: boolean };
      if (s?.status === "downloaded" && s.version) {
        toast.success(`Update v${s.version} ready`, {
          description: "Restart the app to apply the latest update.",
          duration: Infinity,
          action: {
            label: "Restart Now",
            onClick: () => void api.installUpdate(),
          },
        });
      } else if (s?.status === "available" && s.manual && s.version) {
        toast.info(`Update v${s.version} available`, {
          description: "Download the latest build from ReachEngine.",
          duration: 15000,
          action: {
            label: "Download",
            onClick: () => void api.openReleasePage(s.version),
          },
        });
      }
    });
  }, []);

  useEffect(() => {
    if (isMac) document.documentElement.classList.add("platform-mac");
  }, [isMac]);

  return (
    <div className="flex h-full overflow-hidden">
      <AppSidebar active={view} onNavigate={setView} onLogout={onLogout} collapsed={view === "map" || view === "campaigns"} />
      <main className="min-w-0 flex-1 overflow-hidden">
        <div className={view === "map" ? "page-enter h-full w-full" : "hidden"}>
          <MapView onNavigate={setView} />
        </div>
        {view !== "map" && (
          <div key={view} className="page-enter h-full w-full">
            {view === "dashboard" && <DashboardView onNavigate={setView} />}
            {view === "campaigns" && <CampaignsView />}
            {view === "mailer" && <MailCampaignsView />}
            {view === "jobs" && <JobsView onNavigate={setView} />}
            {view === "settings" && <SettingsView />}
          </div>
        )}
      </main>
    </div>
  );
}

export default function App() {
  useGlobalEvents();
  const [auth, setAuth] = useState<{
    checked: boolean;
    connected: boolean;
    serverUrl: string;
    email: string;
  }>({
    checked: false,
    connected: false,
    serverUrl: "https://mailer.blueglobaltechnology.com",
    email: "",
  });

  useEffect(() => {
    return onEvent("updater:status", (data: unknown) => {
      const s = data as { status?: string; version?: string; manual?: boolean };
      if (s?.status === "downloaded" && s.version) {
        toast.success(`Update v${s.version} ready`, {
          description: "Restart the app to apply the latest update.",
          duration: Infinity,
          action: {
            label: "Restart Now",
            onClick: () => void api.installUpdate(),
          },
        });
      } else if (s?.status === "available" && s.manual && s.version) {
        toast.info(`Update v${s.version} available`, {
          description: "Download the latest build from ReachEngine.",
          duration: 15000,
          action: {
            label: "Download",
            onClick: () => void api.openReleasePage(s.version),
          },
        });
      }
    });
  }, []);

  useEffect(() => {
    api
      .getReachEngineAuth()
      .then((res) =>
        setAuth({
          checked: true,
          connected: res.connected,
          serverUrl: res.serverUrl,
          email: res.email,
        })
      )
      .catch(() =>
        setAuth((prev) => ({
          ...prev,
          checked: true,
          connected: false,
        }))
      );
  }, []);

  const handleLogout = async () => {
    await api.logoutReachEngine().catch(() => {});
    setAuth((prev) => ({ ...prev, connected: false, email: "" }));
  };

  if (!auth.checked) {
    return <div className="h-full w-full bg-[var(--color-paper)]" />;
  }

  if (!auth.connected) {
    return (
      <LoginView
        defaultServerUrl={auth.serverUrl}
        onSuccess={({ serverUrl, email }) =>
          setAuth({ checked: true, connected: true, serverUrl, email })
        }
      />
    );
  }

  return <Shell onLogout={() => void handleLogout()} />;
}
