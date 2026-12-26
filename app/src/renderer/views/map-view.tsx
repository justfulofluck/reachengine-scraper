import { GlobeMap, type GlobeMapMode } from "@/components/globe-map";
import L from "leaflet";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import "leaflet/dist/leaflet.css";
import { Grid } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Circle, MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { toast } from "sonner";
import { GridOverlay, computeGridCellCount } from "@/components/grid-overlay";
import { LiveLeadsLayer, LiveScanPanel, LiveTilesLayer } from "@/components/live-scan";
import { ResultsDialog } from "@/components/results-dialog";
import { LocationSearch } from "@/components/location-search";
import {
  DEFAULT_FORM,
  ScrapeConfigPanel,
  type ScrapeFormState,
} from "@/components/scrape-config-panel";
import { useExportJob, useJobs, useStartScrape } from "@/hooks/use-jobs";
import { trackJob, useLiveScan } from "@/lib/live-scan";
import { api } from "@/lib/wails";
import { formFromJob } from "@/lib/job-form";
import { useMapPalette } from "@/lib/map-palette";
import type { View } from "@/lib/navigation";
import { cn } from "@/lib/utils";

// Fix Leaflet default marker icons under a bundler.
delete (L.Icon.Default.prototype as unknown as { _getIconUrl?: unknown })._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

/** Captures the Leaflet map instance for imperative control. */
function MapInstance({ mapRef }: { mapRef: React.MutableRefObject<L.Map | null> }) {
  const map = useMap();
  mapRef.current = map;
  return null;
}

/** Forwards map clicks to the parent. */
function ClickHandler({ onClick }: { onClick: (lat: number, lon: number) => void }) {
  useMapEvents({
    click(e) {
      onClick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

interface MapViewProps {
  onNavigate: (view: View) => void;
}

export function MapView({ onNavigate }: MapViewProps) {
  const [form, setForm] = useState<ScrapeFormState>(DEFAULT_FORM);
  const [showGrid, setShowGrid] = useState(true);
  const [mapMode, setMapMode] = useState<GlobeMapMode>("satellite");
  const [askCity, setAskCity] = useState(true);

  // Start new scans with the default request method from Settings → Plugins,
  // unless the user already picked one in this form.
  useEffect(() => {
    let cancelled = false;
    api
      .getPluginSettings()
      .then((s) => {
        if (cancelled) return;
        setForm((f) => ({
          ...f,
          searchTransport:
            f.searchTransport === DEFAULT_FORM.searchTransport
              ? s.searchTransport
              : f.searchTransport,
          proxies: f.proxies || s.proxies || "",
        }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const mapRef = useRef<L.Map | null>(null);

  const startScrape = useStartScrape();
  const live = useLiveScan();

  // Opening or resuming a job loads the settings it was started with into the
  // form (keywords, name, centre, radius, strategy…), once per job. A scan
  // started from this form already matches it, so it carries no settings here.
  const formFilledFor = useRef<string | null>(null);
  useEffect(() => {
    if (!live.jobId || !live.config || formFilledFor.current === live.jobId) return;
    formFilledFor.current = live.jobId;
    setForm((f) => ({ ...f, ...formFromJob({ name: live.jobName, data: live.config }) }));
  }, [live.jobId, live.jobName, live.config]);
  const palette = useMapPalette();
  const liveActive = live.jobId !== null;
  const exportJob = useExportJob();
  const [resultsFor, setResultsFor] = useState<{ id: string; name: string } | null>(null);

  // The live board docks beside the map and changes its width: tell Leaflet.
  useEffect(() => {
    const id = requestAnimationFrame(() => mapRef.current?.invalidateSize());
    return () => cancelAnimationFrame(id);
  }, [liveActive]);

  // Bring the job's area into view once per job (new, resumed or opened from
  // Jobs). The panels are docked beside the map, so only a small margin.
  const fittedFor = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !live.jobId || live.tiles.size === 0 || fittedFor.current === live.jobId) return;
    let minLat = 90,
      maxLat = -90,
      minLon = 180,
      maxLon = -180;
    for (const t of live.tiles.values()) {
      minLat = Math.min(minLat, t.lat);
      maxLat = Math.max(maxLat, t.lat);
      minLon = Math.min(minLon, t.lon);
      maxLon = Math.max(maxLon, t.lon);
    }
    map.fitBounds(
      [
        [minLat, minLon],
        [maxLat, maxLon],
      ],
      { padding: [48, 48], maxZoom: 16 }
    );
    fittedFor.current = live.jobId;
  }, [live.jobId, live.tiles]);
  // Keep the jobs cache warm so the Jobs view is instant after navigating.
  useJobs(true);

  const lat = parseFloat(form.lat) || 25.2048;
  const lon = parseFloat(form.lon) || 55.2708;

  const gridCellCount = useMemo(
    () => computeGridCellCount(lat, lon, form.radius, form.zoom),
    [lat, lon, form.radius, form.zoom]
  );

  const patch = useCallback((p: Partial<ScrapeFormState>) => setForm((f) => ({ ...f, ...p })), []);

  const setCenter = useCallback(
    (newLat: number, newLon: number, pan = true) => {
      patch({ lat: newLat.toFixed(6), lon: newLon.toFixed(6) });
      if (pan && mapRef.current) mapRef.current.panTo([newLat, newLon]);
    },
    [patch]
  );

  const handleMarkerDrag = useCallback(
    (e: L.DragEndEvent) => {
      const pos = (e.target as L.Marker).getLatLng();
      setCenter(pos.lat, pos.lng, false);
    },
    [setCenter]
  );

  const handleLocationSelect = useCallback(
    (
      newLat: number,
      newLon: number,
      bounds: { south: number; north: number; west: number; east: number } | null
    ) => {
      patch({ lat: newLat.toFixed(6), lon: newLon.toFixed(6) });
      const map = mapRef.current;
      if (!map) return;
      if (bounds) {
        map.fitBounds(
          [
            [bounds.south, bounds.west],
            [bounds.north, bounds.east],
          ],
          { maxZoom: 15, padding: [10, 10] }
        );
      } else {
        map.setView([newLat, newLon], 12);
      }
    },
    [patch]
  );

  const handleStart = useCallback(() => {
    if (!form.keywords.trim()) {
      toast.error("Enter at least one keyword.");
      return;
    }
    startScrape.mutate(
      {
        name: form.name || "Untitled Job",
        keywords: form.keywords,
        lang: form.lang || "en",
        zoom: form.zoom || 15,
        lat: form.lat || "0",
        lon: form.lon || "0",
        depth: form.depth || 10,
        email: form.email,
        fast_mode: form.fastMode,
        radius: form.radius || 10000,
        max_time: form.maxTime || "10m",
        proxies: form.proxies || "",
        delay: form.delay || 0,
        strategy: form.strategy || "standard",
        monitor_reviews: form.monitorReviews,
        search_transport: form.searchTransport,
        place_pages: form.placePages,
        reviews_after: form.reviewsAfter || undefined,
        reviews_before: form.reviewsBefore || undefined,
      },
      {
        // Stay on the map: the live tile view is the job's progress screen.
        onSuccess: (job) => trackJob(job.id, job.name),
        onError: (err) => {
          toast.error(String(err));
        },
      }
    );
  }, [form, startScrape]);

  return (
    <div className="flex h-full w-full overflow-hidden">
      {/* Route column: the scan's settings, docked */}
      <ScrapeConfigPanel
        form={form}
        onChange={patch}
        onSubmit={handleStart}
        starting={startScrape.isPending}
        running={live.status === "running" || live.status === "pending"}
      />

      {/* The map */}
      <div className="relative h-full min-w-0 flex-1 overflow-hidden">
        <GlobeMap
          lat={lat}
          lon={lon}
          radiusKm={form.radius / 1000}
          zoom={form.zoom}
          dark={true}
          showGrid={showGrid || liveActive}
          mapMode={mapMode}
          onCenterChange={(a, b) => {
            setAskCity(false);
            setCenter(a, b);
          }}
        />

        {/* Prompt for city when New Scrape opens without an active job */}
        {!liveActive && askCity && (
          <div className="absolute inset-0 z-[550] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
            <div className="w-full max-w-md rounded-[var(--radius-sheet)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 shadow-[var(--shadow-pop)]">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                Which city do you want to scrape?
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Search for a city, area, or country to center the map.
              </p>
              <div className="mt-4">
                <LocationSearch
                  autoFocus
                  placeholder="Enter city name (e.g. Mumbai, London, New York)…"
                  onSelect={(a, b, bounds) => {
                    setAskCity(false);
                    handleLocationSelect(a, b, bounds);
                  }}
                />
              </div>
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => setAskCity(false)}
                  className="cursor-pointer text-xs text-muted-foreground transition-colors hover:text-foreground"
                >
                  Or pick on map →
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Place search and the tile preview toggle, on the map */}
        <div className="pointer-events-none absolute inset-x-4 top-4 z-[500] flex items-start justify-between gap-3 max-[960px]:flex-col">
          <div className="pointer-events-auto w-[clamp(13rem,22vw,20rem)]">
            <LocationSearch onSelect={handleLocationSelect} />
          </div>
          <div className="pointer-events-auto flex items-center gap-2">
            <div className="flex h-8 items-center rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper-3)] p-0.5 text-xs font-medium shadow-[var(--shadow-control)]">
              <button
                type="button"
                onClick={() => setMapMode("satellite")}
                className={cn(
                  "h-full cursor-pointer rounded-[calc(var(--radius-control)-2px)] px-2.5 transition-colors",
                  mapMode === "satellite"
                    ? "bg-[var(--color-fill-3)] text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Satellite
              </button>
              <button
                type="button"
                onClick={() => setMapMode("vice")}
                className={cn(
                  "h-full cursor-pointer rounded-[calc(var(--radius-control)-2px)] px-2.5 transition-colors",
                  mapMode === "vice"
                    ? "bg-gradient-to-r from-fuchsia-600 to-cyan-500 text-white"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Vice 3D
              </button>
            </div>
            {!liveActive && (
              <button
                type="button"
                onClick={() => setShowGrid((v) => !v)}
                aria-pressed={showGrid}
                className={cn(
                  "flex h-8 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--color-rule)] bg-[var(--color-paper-3)] px-2.5 text-xs font-medium shadow-[var(--shadow-control)] transition-colors duration-[var(--dur-micro)]",
                  showGrid
                    ? "text-[var(--text-accent)]"
                    : "text-foreground hover:bg-[var(--color-fill-1)]"
                )}
              >
                <Grid className="h-[15px] w-[15px]" />
                <span className="max-sm:hidden">
                  {showGrid ? `${gridCellCount.toLocaleString()} tiles shown` : "Show tiles"}
                </span>
                <span className="hidden max-sm:inline">{gridCellCount.toLocaleString()}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* The live board, docked */}
      {liveActive && (
        <LiveScanPanel onShowLeads={() => onNavigate?.("jobs")} />
      )}

      <ResultsDialog
        jobId={resultsFor?.id ?? null}
        jobName={resultsFor?.name ?? ""}
        onClose={() => setResultsFor(null)}
      />
    </div>
  );
}
