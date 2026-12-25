import { useEffect, useRef } from "react";

export interface BlinkingSquaresProps {
  gridSize?: number;
  squareSize?: number;
  fadeStart?: number;
  fadeEnd?: number;
  falloff?: number;
  minBrightness?: number;
  twinkleSpeed?: number;
  rhythm?: "rows" | "columns" | "random";
  grouping?: number;
  seed?: number;
  squareColor?: string;
  glintColor?: string;
  className?: string;
}

function mulberry32(a: number) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [58, 184, 255];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function BlinkingSquares({
  gridSize = 23,
  squareSize = 0.65,
  fadeStart = 0.12,
  fadeEnd = 0.88,
  falloff = 1.2,
  minBrightness = 0.8,
  twinkleSpeed = 1.05,
  rhythm = "rows",
  grouping = 0.86,
  seed = 13,
  squareColor = "#3ab8ff",
  glintColor = "#e0ffe4",
  className = "",
}: BlinkingSquaresProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const baseRgb = hexToRgb(squareColor);
    const glintRgb = hexToRgb(glintColor);

    let width = 0;
    let height = 0;
    let cols = gridSize;
    let rows = gridSize;
    let cellSize = 0;
    let cells: Array<{
      col: number;
      row: number;
      phase: number;
      freq: number;
      glintPhase: number;
      fade: number;
    }> = [];

    const buildGrid = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      cellSize = Math.max(12, Math.max(width, height) / gridSize);
      cols = Math.ceil(width / cellSize) + 1;
      rows = Math.ceil(height / cellSize) + 1;

      const rng = mulberry32(seed);
      const rowPhases = Array.from({ length: rows }, () => rng() * Math.PI * 2);
      const colPhases = Array.from({ length: cols }, () => rng() * Math.PI * 2);

      cells = [];
      const cx = width / 2;
      const cy = height / 2;
      const maxDist = Math.hypot(cx, cy) || 1;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = (c + 0.5) * cellSize;
          const y = (r + 0.5) * cellSize;
          const normDist = Math.hypot(x - cx, y - cy) / maxDist;

          let fade = 1;
          if (normDist > fadeStart) {
            const span = Math.max(0.01, fadeEnd - fadeStart);
            const t = Math.min(1, (normDist - fadeStart) / span);
            fade = Math.pow(1 - t, falloff);
          }

          const randPhase = rng() * Math.PI * 2;
          const groupBase =
            rhythm === "rows"
              ? rowPhases[r]! + c * 0.14
              : rhythm === "columns"
                ? colPhases[c]! + r * 0.14
                : randPhase;

          const phase = groupBase * grouping + randPhase * (1 - grouping);
          const freq = 0.75 + rng() * 0.65;
          const glintPhase = rng() * Math.PI * 2;

          cells.push({ col: c, row: r, phase, freq, glintPhase, fade });
        }
      }
    };

    buildGrid();
    const ro = new ResizeObserver(buildGrid);
    ro.observe(canvas);

    let rafId = 0;
    const start = performance.now();

    const draw = (now: number) => {
      const t = ((now - start) / 1000) * twinkleSpeed;
      ctx.clearRect(0, 0, width, height);

      const sq = cellSize * squareSize;
      const offset = (cellSize - sq) / 2;
      const radius = Math.max(2, sq * 0.14);

      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i]!;
        if (cell.fade <= 0.01) continue;

        const wave = 0.5 + 0.5 * Math.sin(t * cell.freq * 1.8 + cell.phase);
        const brightness = minBrightness + (1 - minBrightness) * wave;
        const glint = Math.pow(
          Math.max(0, Math.sin(t * cell.freq * 2.4 + cell.glintPhase)),
          8
        );

        const r = Math.round(baseRgb[0] + (glintRgb[0] - baseRgb[0]) * glint);
        const g = Math.round(baseRgb[1] + (glintRgb[1] - baseRgb[1]) * glint);
        const b = Math.round(baseRgb[2] + (glintRgb[2] - baseRgb[2]) * glint);
        const alpha = Math.max(0, Math.min(1, brightness * cell.fade * (0.24 + glint * 0.55)));

        const x = cell.col * cellSize + offset;
        const y = cell.row * cellSize + offset;

        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.roundRect(x, y, sq, sq, radius);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [
    gridSize,
    squareSize,
    fadeStart,
    fadeEnd,
    falloff,
    minBrightness,
    twinkleSpeed,
    rhythm,
    grouping,
    seed,
    squareColor,
    glintColor,
  ]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none block h-full w-full ${className}`}
    />
  );
}
