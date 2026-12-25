import { CloudUpload, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, onEvent } from "@/lib/wails";

/**
 * Direct "Save Leads" button that pushes the job's scraped leads to the
 * connected ReachEngine Server under Leads.
 */
export function ExportMenu({ jobId, emailOnly = false }: { jobId: string; emailOnly?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  useEffect(
    () =>
      onEvent("plugins:export-progress", (p) => {
        const x = p as { jobId?: string; done?: number; total?: number } | null;
        if (x?.jobId === jobId && typeof x.done === "number") {
          setProgress({ done: x.done, total: x.total ?? 0 });
        }
      }),
    [jobId]
  );

  const handleSaveLeads = async () => {
    setBusy(true);
    setProgress(null);
    try {
      const r = await api.exportWith(jobId, "reachengine", emailOnly ? { emailOnly: true } : undefined);
      if (r) {
        toast.success(`Saved ${r.exported} leads to ${r.location}`);
        if (r.errors?.length) toast.warning(`Some rows were skipped: ${r.errors[0]}`);
      }
    } catch (err) {
      toast.error(`Save leads failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const label = busy
    ? progress
      ? `Saving ${progress.done}/${progress.total}…`
      : "Saving…"
    : "Save Leads";

  return (
    <Button size="sm" disabled={busy} onClick={() => void handleSaveLeads()}>
      {busy ? <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" /> : <CloudUpload className="h-3.5 w-3.5" />}
      {label}
    </Button>
  );
}
