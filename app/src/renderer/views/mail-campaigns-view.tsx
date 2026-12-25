import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Layers, Loader2, RefreshCw, UploadCloud } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useJobs } from "@/hooks/use-jobs";
import { api } from "@/lib/wails";

interface ServerTemplate {
  id: number;
  name?: string;
  subject?: string;
}

export function MailCampaignsView() {
  const { data: jobs = [] } = useJobs(true);
  const [selectedJobId, setSelectedJobId] = useState<string>("");
  const [dailyLimit, setDailyLimit] = useState<number>(300);
  const [listPrefix, setListPrefix] = useState<string>("");
  const [templateId, setTemplateId] = useState<number | "">("");
  const [pushing, setPushing] = useState(false);
  const [error, setError] = useState<string>("");
  const [successMsg, setSuccessMsg] = useState<string>("");

  const availableJobs = jobs;

  useEffect(() => {
    if (!selectedJobId && availableJobs.length > 0) {
      const first = availableJobs[0]!;
      setSelectedJobId(first.id);
      setListPrefix(first.name || "Lead List");
    }
  }, [availableJobs, selectedJobId]);

  const { data: profile } = useQuery({
    queryKey: ["reachengine", "profile"],
    queryFn: () => api.getReachEngineProfile(),
  });

  useEffect(() => {
    const limits = (profile?.custom_limits ?? {}) as Record<string, unknown>;
    const rawLimit =
      limits.daily_emails ??
      limits.daily_limit ??
      profile?.daily_limit ??
      profile?.daily_email_limit;
    const parsed = Number(rawLimit);
    if (Number.isFinite(parsed) && parsed > 0) {
      setDailyLimit(Math.floor(parsed));
    }
  }, [profile]);

  const {
    data: templates = [],
    isLoading: loadingTemplates,
    refetch: refetchTemplates,
  } = useQuery({
    queryKey: ["reachengine", "templates"],
    queryFn: () => api.getReachEngineTemplates() as Promise<ServerTemplate[]>,
  });

  const { data: preview, isLoading: loadingPreview } = useQuery({
    queryKey: ["reachengine", "preview-distribution", selectedJobId, dailyLimit],
    queryFn: () => api.previewLeadDistribution(selectedJobId, dailyLimit),
    enabled: Boolean(selectedJobId),
  });

  const handlePush = async () => {
    setError("");
    setSuccessMsg("");
    if (!selectedJobId) {
      setError("Please select a scrape job.");
      return;
    }
    const selectedTpl = templates.find((t) => t.id === Number(templateId));
    const templateName = selectedTpl?.name || selectedTpl?.subject || undefined;

    setPushing(true);
    try {
      const res = await api.pushDistributedLists({
        jobId: selectedJobId,
        listPrefix: listPrefix.trim() || "Lead List",
        dailyLimit,
        templateName,
      });
      setSuccessMsg(
        `Saved ${res.saved.length} list(s) to ReachEngine (${res.saved.map((s) => `Day ${s.day}: ${s.count}`).join(", ")}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to push lists to server.");
    } finally {
      setPushing(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto px-6 py-6 md:px-8">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Lead Distribution</h1>
          <p className="text-xs text-muted-foreground">
            Split scraped leads by your profile&apos;s daily limit and push ready-to-send lists to ReachEngine.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void refetchTemplates();
          }}
        >
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Sync Templates
        </Button>
      </div>

      <div className="max-w-2xl">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Layers className="h-4 w-4 text-[var(--text-accent)]" />
              Distribute &amp; Push Leads
            </CardTitle>
            <CardDescription>
              Filters valid emails, removes duplicates, and saves day-wise lists on your ReachEngine server.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="mc-job">Scrape Job</Label>
              <select
                id="mc-job"
                value={selectedJobId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedJobId(id);
                  const found = availableJobs.find((j) => j.id === id);
                  if (found) setListPrefix(found.name || "Lead List");
                }}
                className="flex h-9 w-full rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-sm"
              >
                {availableJobs.length === 0 && <option value="">No scraped jobs found</option>}
                {availableJobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.name || j.id} ({j.status})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="mc-name">List Name Prefix</Label>
                <Input
                  id="mc-name"
                  value={listPrefix}
                  onChange={(e) => setListPrefix(e.target.value)}
                  placeholder="e.g. LA Dentists"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mc-limit">Daily Limit (Profile)</Label>
                <Input
                  id="mc-limit"
                  type="number"
                  min={1}
                  max={5000}
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(Math.max(1, Number(e.target.value) || 300))}
                />
              </div>
            </div>

            {selectedJobId && (
              <div className="rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3 text-xs">
                {loadingPreview ? (
                  <span className="text-muted-foreground">Calculating distribution…</span>
                ) : preview ? (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">{preview.totalScraped} scraped</Badge>
                      <Badge variant="default">{preview.validEmails} valid emails</Badge>
                      {preview.duplicatesRemoved > 0 && (
                        <Badge variant="outline">{preview.duplicatesRemoved} dupes removed</Badge>
                      )}
                      <Badge variant="outline">{preview.totalDays} list(s)</Badge>
                    </div>
                    {preview.batches.length > 0 && (
                      <p className="text-muted-foreground">
                        Batches:{" "}
                        {preview.batches.map((b) => `Day ${b.day} (${b.count})`).join(" → ")}
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="mc-template">Template Tag (Optional)</Label>
              <select
                id="mc-template"
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value ? Number(e.target.value) : "")}
                className="flex h-9 w-full rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-sm"
              >
                <option value="">
                  {loadingTemplates ? "Loading templates…" : "None (just split by day)"}
                </option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name || t.subject || `Template #${t.id}`}
                  </option>
                ))}
              </select>
            </div>

            {error && (
              <p className="rounded-[var(--radius-control)] border border-[var(--color-error)]/40 bg-[var(--tint-error)] px-3 py-2 text-xs text-[var(--text-error)]">
                {error}
              </p>
            )}
            {successMsg && (
              <p className="flex items-center gap-1.5 rounded-[var(--radius-control)] border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                {successMsg}
              </p>
            )}

            <Button
              className="w-full"
              disabled={pushing || !selectedJobId || (preview?.validEmails ?? 0) === 0}
              onClick={() => void handlePush()}
            >
              {pushing ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <UploadCloud className="mr-1.5 h-4 w-4" />
              )}
              Push Distributed Lists to Server
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
