import { useQueries } from "@tanstack/react-query";
import {
  AlertTriangle,
  ChevronRight,
  Compass,
  Loader2,
  MapPin,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useJobs } from "@/hooks/use-jobs";
import { openJob } from "@/lib/live-scan";
import type { View } from "@/lib/navigation";
import { cn, relativeTime } from "@/lib/utils";
import { api, type JobSummary } from "@/lib/wails";
import { RESUMABLE, StatusBadge } from "@/views/jobs-view";

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: typeof Users;
  label: string;
  value: string;
  sub: string;
  accent: string;
}) {
  return (
    <div className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-card p-5 shadow-[var(--shadow-card)]">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
          {label}
        </span>
        <span
          className={cn(
            "flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)]",
            accent
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div className="num mt-3 text-[2rem] font-semibold leading-none tracking-[-0.02em] text-foreground">
        {value}
      </div>
      <p className="mt-2 truncate text-xs text-[var(--color-muted)]">{sub}</p>
    </div>
  );
}

function formatArea(km2: number): string {
  if (km2 <= 0) return "0 km²";
  if (km2 < 10) return `${km2.toFixed(1)} km²`;
  return `${Math.round(km2).toLocaleString()} km²`;
}

export function DashboardView({ onNavigate }: { onNavigate: (view: View) => void }) {
  const { data: jobs, isLoading } = useJobs(true);
  const [playwrightMissing, setPlaywrightMissing] = useState(false);

  useEffect(() => {
    api
      .checkPlaywrightInstalled()
      .then((installed) => setPlaywrightMissing(!installed))
      .catch(() => {});
  }, []);

  const summaries = useQueries({
    queries: (jobs ?? []).map((job) => ({
      queryKey: ["summary", job.id],
      queryFn: () => api.getJobSummary(job.id),
      refetchInterval: job.status === "running" ? 3000 : (false as const),
    })),
  });

  const stats = useMemo(() => {
    const list = jobs ?? [];
    let leads = 0;
    let withEmail = 0;
    let withPhone = 0;
    let tilesDone = 0;
    const areaByCity = new Map<string, number>();

    list.forEach((job, i) => {
      const s: JobSummary | null | undefined = summaries[i]?.data;
      if (s) {
        leads += s.places;
        withEmail += s.withEmail;
        withPhone += s.withPhone;
        tilesDone += s.tilesDone;
      }
      const lat = parseFloat(job.data?.lat);
      const lon = parseFloat(job.data?.lon);
      const radiusM = Number(job.data?.radius) || 0;
      if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
        const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
        const fullKm2 = Math.PI * (radiusM / 1000) ** 2;
        const ratio =
          job.status === "completed"
            ? 1
            : s && s.tilesTotal > 0
              ? Math.min(1, s.tilesDone / s.tilesTotal)
              : 0;
        const scrapedKm2 = fullKm2 * ratio;
        areaByCity.set(key, Math.max(areaByCity.get(key) ?? 0, scrapedKm2));
      }
    });

    let totalAreaKm2 = 0;
    for (const a of areaByCity.values()) totalAreaKm2 += a;

    return {
      totalJobs: list.length,
      completed: list.filter((j) => j.status === "completed").length,
      running: list.filter((j) => j.status === "running" || j.status === "pending").length,
      resumable: list.filter((j) => RESUMABLE.has(j.status)).length,
      leads,
      withEmail,
      withPhone,
      tilesDone,
      cities: areaByCity.size,
      totalAreaKm2,
    };
  }, [jobs, summaries]);

  const recent = (jobs ?? []).slice(0, 6);

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto max-w-5xl px-6 py-8">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              Overview of your scraped leads, covered cities, and total search area.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-[var(--color-muted)]">
            <span className="rounded-full border border-[var(--color-rule)] bg-card px-2.5 py-1">
              <strong className="text-foreground">{stats.completed}</strong> completed
            </span>
            {stats.running > 0 && (
              <span className="rounded-full border border-[var(--color-rule)] bg-card px-2.5 py-1 text-[var(--text-accent)]">
                <strong>{stats.running}</strong> running
              </span>
            )}
            {stats.resumable > 0 && (
              <span className="rounded-full border border-[var(--color-rule)] bg-card px-2.5 py-1">
                <strong className="text-foreground">{stats.resumable}</strong> resumable
              </span>
            )}
          </div>
        </div>

        {playwrightMissing && (
          <div className="mb-6 flex items-center gap-3 rounded-[var(--radius-card)] bg-[var(--tint-warning)] px-4 py-3 text-[var(--text-warning)]">
            <AlertTriangle className="h-[15px] w-[15px] shrink-0" />
            <p className="flex-1 text-sm">
              No browser found. Install Google Chrome (recommended), or the built-in browser from
              Settings.
            </p>
            <Button variant="outline" size="sm" onClick={() => onNavigate("settings")}>
              Install
            </Button>
          </div>
        )}

        {/* Primary metrics */}
        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            icon={Users}
            label="Leads Scraped"
            value={stats.leads.toLocaleString()}
            sub={`${stats.withEmail.toLocaleString()} with email · ${stats.withPhone.toLocaleString()} with phone`}
            accent="bg-[var(--tint-accent)] text-[var(--text-accent)]"
          />
          <StatCard
            icon={MapPin}
            label="Cities Scraped"
            value={stats.cities.toLocaleString()}
            sub={`Across ${stats.totalJobs} scrape ${stats.totalJobs === 1 ? "job" : "jobs"}`}
            accent="bg-[var(--tint-success)] text-[var(--text-success)]"
          />
          <StatCard
            icon={Compass}
            label="Area Scraped"
            value={formatArea(stats.totalAreaKm2)}
            sub={`${stats.tilesDone.toLocaleString()} map tiles scanned`}
            accent="bg-[var(--color-fill-2)] text-foreground"
          />
        </div>

        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-medium">Recent jobs</h2>
          <Button variant="link" size="sm" onClick={() => onNavigate("jobs")} className="px-0">
            View all
          </Button>
        </div>

        {isLoading ? (
          <div className="flex h-32 items-center justify-center text-sm text-muted-foreground">
            <Loader2 className="mr-2 motion-safe:animate-spin" />
            Loading jobs
          </div>
        ) : recent.length === 0 ? (
          <div className="flex flex-col items-start gap-2 rounded-[var(--radius-card)] border border-dashed border-[var(--color-ink-rule)] px-5 py-8">
            <p className="text-sm font-semibold">No scrapes yet</p>
            <p className="text-sm text-[var(--color-muted)]">
              Open New Scrape from the sidebar to pick a city and start extracting leads.
            </p>
          </div>
        ) : (
          <ul className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-card shadow-[var(--shadow-card)]">
            {recent.map((job, i) => {
              const s = summaries[i]?.data;
              const radiusKm = Math.round((Number(job.data?.radius) || 0) / 1000);
              return (
                <li key={job.id} className="border-b border-[var(--color-rule)] last:border-b-0">
                  <button
                    type="button"
                    className="group flex w-full cursor-pointer items-center gap-4 px-4 py-3 text-left transition-colors duration-[var(--dur-micro)] hover:bg-[var(--color-fill-1)]"
                    title="Show on map"
                    onClick={() => {
                      void openJob(job).then(() => onNavigate("map"));
                    }}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {job.name || "Untitled"}
                      </span>
                      <span className="block text-xs text-[var(--color-muted)]">
                        {relativeTime(job.date)}
                        {s ? ` · ${s.places.toLocaleString()} leads` : ""}
                        {radiusKm > 0 ? ` · ${radiusKm} km radius` : ""}
                      </span>
                    </span>
                    <StatusBadge status={job.status} />
                    <ChevronRight className="h-4 w-4 shrink-0 text-[var(--color-label-tertiary)] transition-transform duration-[var(--dur-micro)] group-hover:translate-x-0.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
