import { Check, Download, Loader2, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PluginsSettings } from "@/components/plugins-settings";
import { ProxyIndicator } from "@/components/proxy-indicator";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/wails";
import type { SelectorStat } from "@/lib/wails";
import { cn } from "@/lib/utils";

export function SettingsView() {
  const [pwInstalled, setPwInstalled] = useState<boolean | null>(null);
  const [pwInstalling, setPwInstalling] = useState(false);
  const [selectorHealth, setSelectorHealth] = useState<SelectorStat[] | null>(null);
  const [appInfo, setAppInfo] = useState<Record<string, string>>({});
  const [proxies, setProxies] = useState("");
  const [savingProxies, setSavingProxies] = useState(false);

  useEffect(() => {
    api
      .checkPlaywrightInstalled()
      .then(setPwInstalled)
      .catch(() => setPwInstalled(null));
    api
      .getAppInfo()
      .then(setAppInfo)
      .catch(() => setAppInfo({}));
    api
      .getSelectorHealth()
      .then(setSelectorHealth)
      .catch(() => setSelectorHealth(null));
    api
      .getPluginSettings()
      .then((s) => setProxies(s.proxies ?? ""))
      .catch(() => {});
  }, []);

  const saveProxies = async () => {
    setSavingProxies(true);
    try {
      await api.savePluginSettings({ proxies });
      toast.success("Proxies saved");
    } catch (err) {
      toast.error(`Failed to save proxies: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingProxies(false);
    }
  };

  const installPlaywright = async () => {
    setPwInstalling(true);
    try {
      await api.installPlaywright();
      setPwInstalled(true);
    } catch (err) {
      toast.error(`Browser install failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setPwInstalling(false);
    }
  };

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto max-w-2xl px-6 py-6">
        <h1 className="mb-6 text-xl font-bold tracking-tight">Settings</h1>

        <div className="space-y-5">
          {/* Browser */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Browser</CardTitle>
              <CardDescription className="text-xs">
                Used for Google sessions and for websites that need JavaScript.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm">
                {appInfo.browser === "system-chrome" ? (
                  <>
                    <span className="flex h-6 w-6 items-center justify-center rounded-[6px] bg-[var(--tint-success)] text-[var(--text-success)]">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    <span>Google Chrome found and used automatically (recommended)</span>
                  </>
                ) : pwInstalled === null ? (
                  <span className="text-muted-foreground">Checking…</span>
                ) : pwInstalled ? (
                  <span className="text-warning">
                    Using the built-in browser. Install Google Chrome for fewer blocks: Google can
                    recognise the built-in one as automated.
                  </span>
                ) : (
                  <span className="text-warning">
                    No browser found. Install Google Chrome, or the built-in one.
                  </span>
                )}
              </div>
              {appInfo.browser !== "system-chrome" && !pwInstalled && (
                <Button size="sm" onClick={() => void installPlaywright()} disabled={pwInstalling}>
                  {pwInstalling ? <Loader2 className="motion-safe:animate-spin" /> : <Download />}
                  {pwInstalling ? "Installing…" : "Install built-in"}
                </Button>
              )}
            </CardContent>
          </Card>

          {/* Proxies */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Proxies</CardTitle>
              <CardDescription className="text-xs">
                Long scans can trigger Google rate limits. Rotating residential proxies keep the
                grid running; each one is health-checked before a job starts.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <div className="space-y-1.5">
                <Label htmlFor="settings-proxies" className="text-xs">
                  Proxy list, one per line
                </Label>
                <Textarea
                  id="settings-proxies"
                  rows={4}
                  placeholder={"socks5://127.0.0.1:9050\nhttp://user:pass@proxy:8080"}
                  value={proxies}
                  onChange={(e) => setProxies(e.target.value)}
                  className="text-xs font-mono"
                  spellCheck={false}
                />
                <ProxyIndicator proxyText={proxies} />
              </div>
              <Button size="sm" onClick={() => void saveProxies()} disabled={savingProxies}>
                {savingProxies ? <Loader2 className="motion-safe:animate-spin" /> : <Save />}
                {savingProxies ? "Saving…" : "Save Proxies"}
              </Button>
            </CardContent>
          </Card>

          {/* Avoiding blocks */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Avoiding blocks</CardTitle>
              <CardDescription className="text-xs">
                Google limits how fast one internet connection can search. Progress is always saved.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
                <li>Start small: one keyword and a 1 to 3 km radius, and watch the tile map.</li>
                <li>
                  Amber tiles mean Google is pushing back (a 429 or a CAPTCHA). The job pauses
                  itself and resumes automatically after a cool-down of 20 to 60 minutes; retrying
                  sooner makes the block last longer.
                </li>
                <li>
                  Home or office internet works best; a VPN is worse; cloud servers get blocked
                  fast.
                </li>
                <li>
                  For big or daily jobs add rotating residential proxies in Settings above, ideally
                  in the country you are scraping. Website checks go direct (not through proxies),
                  which saves proxy bandwidth.
                </li>
                <li>
                  Keep Google Chrome installed: it is much harder to tell apart from a person.
                </li>
                <li>
                  Pausing, quitting or a crash never loses work: Resume continues from the last
                  tile.
                </li>
              </ul>
            </CardContent>
          </Card>

          {/* Plugins: engines, exporters, MCP, detector check */}
          <h2 className="pt-2 text-sm font-semibold tracking-tight">Plugins</h2>
          <PluginsSettings />

          {/* Scraper Health */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Scraper Health</CardTitle>
              <CardDescription className="text-xs">
                How often each page selector still matches. A high miss rate means Google changed
                its markup.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {selectorHealth === null ? (
                <p className="text-xs text-muted-foreground">No telemetry available.</p>
              ) : selectorHealth.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No data yet. Run a scan and check back.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {selectorHealth.slice(0, 8).map((s) => {
                    const pct = Math.round(s.miss_rate * 100);
                    return (
                      <div
                        key={s.selector}
                        className="flex items-center justify-between gap-3 text-xs"
                      >
                        <code className="truncate bg-muted px-1.5 py-0.5 text-xs">
                          {s.selector}
                        </code>
                        <span
                          className={cn(
                            "shrink-0 tabular-nums",
                            pct >= 50
                              ? "text-destructive"
                              : pct >= 20
                                ? "text-warning"
                                : "text-muted-foreground"
                          )}
                        >
                          {pct}% missed of {s.hits + s.misses}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <p className="pb-2 text-center text-xs text-muted-foreground">
            ReachEngine Scraper {appInfo.version ?? ""}
          </p>
        </div>
      </div>
    </div>
  );
}
