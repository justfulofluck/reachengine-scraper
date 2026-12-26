import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { SpaceScene, type SpaceCameraState } from "@/components/space-scene";
import { useLiveScan } from "@/lib/live-scan";

maplibregl.setWorkerUrl("./maplibre-gl-worker.mjs");

export type GlobeMapMode = "satellite" | "vice";

interface GlobeMapProps {
  lat: number;
  lon: number;
  radiusKm: number;
  zoom: number;
  dark: boolean;
  showGrid?: boolean;
  mapMode?: GlobeMapMode;
  onCenterChange: (lat: number, lon: number) => void;
}

function getSubsolarPoint(date: Date): { lat: number; lon: number } {
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 1);
  const doy = (date.getTime() - startOfYear) / 86400000;
  // Solar declination in degrees (approx ±23.44°)
  const sunLat = -23.44 * Math.cos(((2 * Math.PI) / 365.25) * (doy + 10));
  const utcHours =
    date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  let sunLon = (12 - utcHours) * 15;
  while (sunLon > 180) sunLon -= 360;
  while (sunLon < -180) sunLon += 360;
  return { lat: sunLat, lon: sunLon };
}

/**
 * Generates a spherical cap polygon centered at the anti-solar point (night side).
 * Using a slightly smaller angular radius creates a soft twilight inner band.
 */
function makeNightGeoJson(date: Date, angularRadiusDeg = 90) {
  const sun = getSubsolarPoint(date);
  const nightLat = (-sun.lat * Math.PI) / 180;
  let nightLonDeg = sun.lon + 180;
  if (nightLonDeg > 180) nightLonDeg -= 360;
  const nightLon = (nightLonDeg * Math.PI) / 180;

  const d = (angularRadiusDeg * Math.PI) / 180;
  const steps = 128;
  const coords: [number, number][] = [];

  for (let i = 0; i <= steps; i++) {
    const bearing = (i * 2 * Math.PI) / steps;
    const pLat = Math.asin(
      Math.sin(nightLat) * Math.cos(d) + Math.cos(nightLat) * Math.sin(d) * Math.cos(bearing)
    );
    let pLon =
      nightLon +
      Math.atan2(
        Math.sin(bearing) * Math.sin(d) * Math.cos(nightLat),
        Math.cos(d) - Math.sin(nightLat) * Math.sin(pLat)
      );
    let lonDeg = (pLon * 180) / Math.PI;
    while (lonDeg > 180) lonDeg -= 360;
    while (lonDeg < -180) lonDeg += 360;
    coords.push([lonDeg, (pLat * 180) / Math.PI]);
  }

  // Reverse winding so MapLibre treats the night hemisphere (not day side) as the polygon interior.
  coords.reverse();

  return {
    type: "FeatureCollection" as const,
    features: [
      {
        type: "Feature" as const,
        properties: {},
        geometry: {
          type: "Polygon" as const,
          coordinates: [coords],
        },
      },
    ],
  };
}

function makeCircleGeoJson(lat: number, lon: number, radiusKm: number) {
  const steps = 64;
  const coords: [number, number][] = [];
  const earthRadiusKm = 6371;
  const latRad = (lat * Math.PI) / 180;
  const d = radiusKm / earthRadiusKm;

  for (let i = 0; i <= steps; i++) {
    const bearing = (i * 2 * Math.PI) / steps;
    const pLat = Math.asin(
      Math.sin(latRad) * Math.cos(d) + Math.cos(latRad) * Math.sin(d) * Math.cos(bearing)
    );
    const pLon =
      ((lon * Math.PI) / 180) +
      Math.atan2(
        Math.sin(bearing) * Math.sin(d) * Math.cos(latRad),
        Math.cos(d) - Math.sin(latRad) * Math.sin(pLat)
      );
    coords.push([(pLon * 180) / Math.PI, (pLat * 180) / Math.PI]);
  }

  return {
    type: "FeatureCollection" as const,
    features: [
      {
        type: "Feature" as const,
        properties: {},
        geometry: {
          type: "Polygon" as const,
          coordinates: [coords],
        },
      },
    ],
  };
}

function makeGridGeoJson(lat: number, lon: number, radiusKm: number, zoom: number) {
  const stepKm = Math.max(0.25, 40075 / Math.pow(2, zoom) / 2);
  const latDegPerKm = 1 / 111.32;
  const lonDegPerKm = 1 / (111.32 * Math.cos((lat * Math.PI) / 180));
  const dLat = stepKm * latDegPerKm;
  const dLon = stepKm * lonDegPerKm;
  const steps = Math.min(20, Math.ceil(radiusKm / stepKm));

  const features: Array<{
    type: "Feature";
    properties: Record<string, never>;
    geometry: { type: "Polygon"; coordinates: [number, number][][] };
  }> = [];

  for (let i = -steps; i <= steps; i++) {
    for (let j = -steps; j <= steps; j++) {
      const distKm = Math.hypot(i * stepKm, j * stepKm);
      if (distKm > radiusKm + stepKm * 0.5) continue;
      const cLat = lat + i * dLat;
      const cLon = lon + j * dLon;
      const hLat = dLat / 2;
      const hLon = dLon / 2;
      features.push({
        type: "Feature",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [cLon - hLon, cLat - hLat],
              [cLon + hLon, cLat - hLat],
              [cLon + hLon, cLat + hLat],
              [cLon - hLon, cLat + hLat],
              [cLon - hLon, cLat - hLat],
            ],
          ],
        },
      });
    }
  }

  return { type: "FeatureCollection" as const, features };
}

const NIGHT_BANDS: ReadonlyArray<{ id: string; deg: number; opacity: number; color: string }> = [
  { id: "night-band-1", deg: 94, opacity: 0.08, color: "#0f172a" },
  { id: "night-band-2", deg: 91, opacity: 0.1, color: "#0b1120" },
  { id: "night-band-3", deg: 88, opacity: 0.12, color: "#070c1a" },
  { id: "night-band-4", deg: 85, opacity: 0.14, color: "#040814" },
  { id: "night-band-5", deg: 81, opacity: 0.15, color: "#02050d" },
  { id: "night-band-6", deg: 76, opacity: 0.16, color: "#010207" },
];

export function GlobeMap({
  lat,
  lon,
  radiusKm,
  zoom,
  dark,
  showGrid = true,
  mapMode = "satellite",
  onCenterChange,
}: GlobeMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const onCenterRef = useRef(onCenterChange);
  onCenterRef.current = onCenterChange;
  const cameraRef = useRef<SpaceCameraState>({ lng: lon, lat, bearing: 0, pitch: 52 });
  const mapModeRef = useRef<GlobeMapMode>(mapMode);
  mapModeRef.current = mapMode;
  const [spaceOpacity, setSpaceOpacity] = useState(0);

  const live = useLiveScan();

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const tileUrl =
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
    const labelUrl =
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";

    const map = new maplibregl.Map({
      container: el,
      attributionControl: false,
      style: {
        version: 8,
        sources: {
          basemap: {
            type: "raster",
            tiles: [tileUrl],
            tileSize: 256,
          },
          labels: {
            type: "raster",
            tiles: [labelUrl],
            tileSize: 256,
          },
        },
        layers: [
          {
            id: "basemap",
            type: "raster",
            source: "basemap",
          },
          {
            id: "labels",
            type: "raster",
            source: "labels",
          },
        ],
      },
      center: [lon, lat],
      zoom: 13,
      pitch: 52,
      maxPitch: 75,
    });

    map.on("style.load", () => {
      try {
        map.setProjection({ type: "globe" });
      } catch {
        // Fallback if globe projection is unavailable
      }
      try {
        map.setSky({
          "sky-color": "#020617",
          "sky-horizon-blend": 0.45,
          "horizon-color": "#1e3a8a",
          "horizon-fog-blend": 0.5,
          "fog-color": "#0f172a",
          "fog-ground-blend": 0.35,
          "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.9, 6, 0.35, 13, 0.12, 16, 0.05],
        } as Parameters<maplibregl.Map["setSky"]>[0]);
      } catch {
        // Optional atmosphere effect
      }

      // Real 3D Terrain (free AWS Terrarium DEM tiles)
      try {
        map.addSource("terrain-dem", {
          type: "raster-dem",
          tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
          tileSize: 256,
          maxzoom: 15,
          encoding: "terrarium",
        });
        map.setTerrain({ source: "terrain-dem", exaggeration: 1.5 });
        map.addLayer({
          id: "terrain-hillshade",
          type: "hillshade",
          source: "terrain-dem",
          paint: {
            "hillshade-exaggeration": 0.35,
            "hillshade-shadow-color": "#020617",
            "hillshade-highlight-color": "#e2e8f0",
          },
        });
      } catch {
        // Non-fatal if terrain DEM is unavailable
      }

      // Real 3D Extruded Buildings (free OpenFreeMap vector tiles) + Vice City / GTA 6 vector layers
      try {
        map.addSource("openfreemap", {
          type: "vector",
          url: "https://tiles.openfreemap.org/planet",
        });
        const isViceInit = mapModeRef.current === "vice";
        const viceVis = isViceInit ? "visible" : "none";

        map.addLayer({
          id: "vice-bg",
          type: "background",
          layout: { visibility: viceVis },
          paint: { "background-color": "#140b2d" },
        });
        map.addLayer({
          id: "vice-parks",
          type: "fill",
          source: "openfreemap",
          "source-layer": "park",
          layout: { visibility: viceVis },
          paint: { "fill-color": "#0d3b3e", "fill-opacity": 0.65 },
        });
        map.addLayer({
          id: "vice-water",
          type: "fill",
          source: "openfreemap",
          "source-layer": "water",
          layout: { visibility: viceVis },
          paint: { "fill-color": "#0891b2", "fill-opacity": 0.9 },
        });
        map.addLayer({
          id: "vice-roads-minor",
          type: "line",
          source: "openfreemap",
          "source-layer": "transportation",
          filter: ["in", ["get", "class"], ["literal", ["minor", "service", "street"]]],
          layout: { visibility: viceVis },
          paint: {
            "line-color": "#4c1d95",
            "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.5, 16, 2],
            "line-opacity": 0.7,
          },
        });
        map.addLayer({
          id: "vice-roads-major",
          type: "line",
          source: "openfreemap",
          "source-layer": "transportation",
          filter: ["in", ["get", "class"], ["literal", ["primary", "secondary", "tertiary"]]],
          layout: { visibility: viceVis },
          paint: {
            "line-color": "#f472b6",
            "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.8, 16, 3.2],
            "line-opacity": 0.88,
          },
        });
        map.addLayer({
          id: "vice-roads-highway",
          type: "line",
          source: "openfreemap",
          "source-layer": "transportation",
          filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk"]]],
          layout: { visibility: viceVis },
          paint: {
            "line-color": "#fbbf24",
            "line-width": ["interpolate", ["linear"], ["zoom"], 6, 1, 16, 4.5],
            "line-opacity": 0.95,
          },
        });
        map.addLayer({
          id: "3d-buildings",
          source: "openfreemap",
          "source-layer": "building",
          type: "fill-extrusion",
          minzoom: 13,
          paint: {
            "fill-extrusion-color": isViceInit
              ? [
                  "interpolate",
                  ["linear"],
                  ["coalesce", ["get", "render_height"], 10],
                  0,
                  "#2e1065",
                  25,
                  "#9d174d",
                  70,
                  "#06b6d4",
                ]
              : [
                  "interpolate",
                  ["linear"],
                  ["coalesce", ["get", "render_height"], 10],
                  0,
                  "#334155",
                  30,
                  "#64748b",
                  100,
                  "#94a3b8",
                ],
            "fill-extrusion-height": ["coalesce", ["get", "render_height"], 10],
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
            "fill-extrusion-opacity": isViceInit ? 0.88 : 0.72,
          },
        });
        if (isViceInit) {
          map.setLayoutProperty("basemap", "visibility", "none");
          if (map.getLayer("terrain-hillshade")) {
            map.setLayoutProperty("terrain-hillshade", "visibility", "none");
          }
        }
      } catch {
        // Non-fatal if vector buildings source is unavailable
      }

      // Smooth multi-layer Day / Night terminator synced with PC clock
      const now = new Date();
      for (const band of NIGHT_BANDS) {
        map.addSource(band.id, {
          type: "geojson",
          data: makeNightGeoJson(now, band.deg),
        });
        map.addLayer({
          id: `${band.id}-fill`,
          type: "fill",
          source: band.id,
          paint: {
            "fill-color": band.color,
            "fill-opacity": band.opacity,
          },
        });
      }

      map.addSource("radius-circle", {
        type: "geojson",
        data: makeCircleGeoJson(lat, lon, radiusKm),
      });
      map.addLayer({
        id: "radius-fill",
        type: "fill",
        source: "radius-circle",
        paint: {
          "fill-color": "#38bdf8",
          "fill-opacity": 0.08,
        },
      });
      map.addLayer({
        id: "radius-line",
        type: "line",
        source: "radius-circle",
        paint: {
          "line-color": "#38bdf8",
          "line-width": 2,
          "line-dasharray": [3, 2],
        },
      });

      map.addSource("grid-cells", {
        type: "geojson",
        data: showGrid ? makeGridGeoJson(lat, lon, radiusKm, zoom) : { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "grid-cells-fill",
        type: "fill",
        source: "grid-cells",
        paint: {
          "fill-color": "#38bdf8",
          "fill-opacity": 0.04,
        },
      });
      map.addLayer({
        id: "grid-cells-line",
        type: "line",
        source: "grid-cells",
        paint: {
          "line-color": "#38bdf8",
          "line-width": 1.25,
          "line-opacity": 0.55,
        },
      });

      map.addSource("live-tiles", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "live-tiles-fill",
        type: "fill",
        source: "live-tiles",
        paint: {
          "fill-color": ["get", "color"],
          "fill-opacity": ["get", "fillOpacity"],
        },
      });
      map.addLayer({
        id: "live-tiles-line",
        type: "line",
        source: "live-tiles",
        paint: {
          "line-color": ["get", "color"],
          "line-width": ["get", "lineWidth"],
          "line-opacity": ["get", "lineOpacity"],
        },
      });

      map.addSource("live-leads", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "live-leads-dots",
        type: "circle",
        source: "live-leads",
        paint: {
          "circle-radius": 4.5,
          "circle-color": ["case", ["get", "hasEmail"], "#0ea5e9", "#ffffff"],
          "circle-stroke-width": 1.2,
          "circle-stroke-color": "#0f172a",
        },
      });
    });

    const marker = new maplibregl.Marker({ color: "#38bdf8", draggable: true })
      .setLngLat([lon, lat])
      .addTo(map);

    marker.on("dragend", () => {
      const pos = marker.getLngLat();
      onCenterRef.current(Number(pos.lat.toFixed(5)), Number(pos.lng.toFixed(5)));
    });

    map.on("click", (e: maplibregl.MapMouseEvent) => {
      onCenterRef.current(Number(e.lngLat.lat.toFixed(5)), Number(e.lngLat.lng.toFixed(5)));
    });

    const syncSpaceCamera = () => {
      const c = map.getCenter();
      cameraRef.current = {
        lng: c.lng,
        lat: c.lat,
        bearing: map.getBearing(),
        pitch: map.getPitch(),
      };
      const z = map.getZoom();
      // Full 3D space scene when zoomed out to globe view (<= 3.5), fade out cleanly by zoom 6.5
      const next = Math.max(0, Math.min(1, (6.5 - z) / 3));
      setSpaceOpacity(next);
    };
    syncSpaceCamera();
    map.on("move", syncSpaceCamera);

    mapRef.current = map;
    markerRef.current = marker;

    // Refresh Day/Night terminator every 60s to stay synced with PC time
    const nightTimer = window.setInterval(() => {
      const t = new Date();
      for (const band of NIGHT_BANDS) {
        const src = map.getSource(band.id) as maplibregl.GeoJSONSource | undefined;
        if (src) src.setData(makeNightGeoJson(t, band.deg));
      }
    }, 60_000);

    return () => {
      window.clearInterval(nightTimer);
      marker.remove();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [dark]);

  // Live toggle between Satellite and Vice City (GTA 6) 3D style without reloading the map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const isVice = mapMode === "vice";
    const viceIds = [
      "vice-bg",
      "vice-parks",
      "vice-water",
      "vice-roads-minor",
      "vice-roads-major",
      "vice-roads-highway",
    ];
    for (const id of viceIds) {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, "visibility", isVice ? "visible" : "none");
      }
    }
    if (map.getLayer("basemap")) {
      map.setLayoutProperty("basemap", "visibility", isVice ? "none" : "visible");
    }
    if (map.getLayer("terrain-hillshade")) {
      map.setLayoutProperty("terrain-hillshade", "visibility", isVice ? "none" : "visible");
    }
    if (map.getLayer("3d-buildings")) {
      map.setPaintProperty(
        "3d-buildings",
        "fill-extrusion-color",
        isVice
          ? [
              "interpolate",
              ["linear"],
              ["coalesce", ["get", "render_height"], 10],
              0,
              "#2e1065",
              25,
              "#9d174d",
              70,
              "#06b6d4",
            ]
          : [
              "interpolate",
              ["linear"],
              ["coalesce", ["get", "render_height"], 10],
              0,
              "#334155",
              30,
              "#64748b",
              100,
              "#94a3b8",
            ]
      );
      map.setPaintProperty("3d-buildings", "fill-extrusion-opacity", isVice ? 0.88 : 0.72);
    }
    try {
      map.setSky(
        (isVice
          ? {
              "sky-color": "#1e0b36",
              "sky-horizon-blend": 0.55,
              "horizon-color": "#ec4899",
              "horizon-fog-blend": 0.65,
              "fog-color": "#fb923c",
              "fog-ground-blend": 0.35,
              "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.9, 6, 0.45, 13, 0.2],
            }
          : {
              "sky-color": "#020617",
              "sky-horizon-blend": 0.45,
              "horizon-color": "#1e3a8a",
              "horizon-fog-blend": 0.5,
              "fog-color": "#0f172a",
              "fog-ground-blend": 0.35,
              "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.9, 6, 0.35, 13, 0.12, 16, 0.05],
            }) as Parameters<maplibregl.Map["setSky"]>[0]
      );
    } catch {
      // Optional atmosphere
    }
  }, [mapMode]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    marker.setLngLat([lon, lat]);
    const circleSrc = map.getSource("radius-circle") as maplibregl.GeoJSONSource | undefined;
    if (circleSrc) {
      circleSrc.setData(makeCircleGeoJson(lat, lon, radiusKm));
    }
    const isLive = Boolean(live.jobId);
    const gridSrc = map.getSource("grid-cells") as maplibregl.GeoJSONSource | undefined;
    if (gridSrc) {
      gridSrc.setData(
        showGrid && !isLive
          ? makeGridGeoJson(lat, lon, radiusKm, zoom)
          : { type: "FeatureCollection", features: [] }
      );
    }
    map.easeTo({ center: [lon, lat], duration: 450 });
  }, [lat, lon, radiusKm, zoom, showGrid, live.jobId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource("live-tiles") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    const features = [...live.tiles.values()]
      .filter((t) => typeof t.lat === "number" && typeof t.lon === "number" && typeof t.sizeKm === "number")
      .map((t) => {
        const hLat = (t.sizeKm / 111.32) / 2;
        const hLon = (t.sizeKm / (111.32 * Math.cos((t.lat * Math.PI) / 180))) / 2;
        const s = t.lat - hLat;
        const n = t.lat + hLat;
        const w = t.lon - hLon;
        const e = t.lon + hLon;
        let color = "#64748b";
        let fillOpacity = 0.06;
        let lineWidth = 1;
        let lineOpacity = 0.35;
        if (t.status === "scanning") {
          color = "#0ea5e9";
          fillOpacity = 0.35;
          lineWidth = 2;
          lineOpacity = 0.95;
        } else if (t.status === "ok") {
          color = "#cbd5e1";
          fillOpacity = Math.min(0.1 + (t.newResults ?? 0) / 60, 0.38);
          lineOpacity = 0.65;
        } else if (t.status === "empty") {
          color = "#475569";
          fillOpacity = 0.08;
          lineOpacity = 0.4;
        } else if (t.status !== "queued") {
          color = "#f59e0b";
          fillOpacity = 0.28;
          lineOpacity = 0.85;
        }
        return {
          type: "Feature" as const,
          properties: { color, fillOpacity, lineWidth, lineOpacity },
          geometry: {
            type: "Polygon" as const,
            coordinates: [
              [
                [w, s],
                [e, s],
                [e, n],
                [w, n],
                [w, s],
              ],
            ],
          },
        };
      });
    src.setData({ type: "FeatureCollection", features });
  }, [live.tiles]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource("live-leads") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    const features = live.leads
      .filter((l) => typeof l.lat === "number" && typeof l.lon === "number")
      .map((l) => ({
        type: "Feature" as const,
        properties: { hasEmail: Boolean(l.hasEmail) },
        geometry: {
          type: "Point" as const,
          coordinates: [l.lon as number, l.lat as number],
        },
      }));
    src.setData({ type: "FeatureCollection", features });
  }, [live.leads]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[radial-gradient(ellipse_at_center,_#060d1f_0%,_#02050d_70%,_#000000_100%)]">
      {/* Real Three.js 3D starfield + orbiting 3D Moon behind the interactive Earth */}
      <SpaceScene opacity={spaceOpacity} cameraRef={cameraRef} />
      <div ref={containerRef} className="relative z-10 h-full w-full" />
    </div>
  );
}
