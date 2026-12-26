import { useEffect, useRef } from "react";
import * as THREE from "three";
import moonTextureUrl from "@/assets/moon.jpg";

export interface SpaceCameraState {
  lng: number;
  lat: number;
  bearing: number;
  pitch: number;
}

interface SpaceSceneProps {
  /** 0..1 visibility multiplier (fade out when zoomed into a city). */
  opacity?: number;
  /** Live MapLibre camera ref for smooth zero-rerender 3D parallax. */
  cameraRef?: React.MutableRefObject<SpaceCameraState>;
}

/**
 * Lightweight Three.js deep-space backdrop behind the interactive MapLibre Earth:
 * - 3D multi-tone starfield slowly drifting with camera parallax
 * - Real 3D textured Moon orbiting on a real-time lunar cycle with directional sunlight
 *
 * Purely visual (pointer-events-none); Earth remains the interactive scrapable map.
 */
export function SpaceScene({ opacity = 1, cameraRef }: SpaceSceneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.set(0, 0, 14);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "low-power",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    // 3D Starfield (two layers: faint deep stars + brighter near stars)
    const starCount = 2400;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    const palette = [
      new THREE.Color("#ffffff"),
      new THREE.Color("#dbeafe"),
      new THREE.Color("#bae6fd"),
      new THREE.Color("#fef3c7"),
      new THREE.Color("#cbd5e1"),
    ];

    for (let i = 0; i < starCount; i++) {
      const r = 40 + Math.random() * 140;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      starPositions[i * 3 + 2] = r * Math.cos(phi);

      const c = palette[Math.floor(Math.random() * palette.length)]!;
      const brightness = 0.45 + Math.random() * 0.55;
      starColors[i * 3] = c.r * brightness;
      starColors[i * 3 + 1] = c.g * brightness;
      starColors[i * 3 + 2] = c.b * brightness;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute("color", new THREE.BufferAttribute(starColors, 3));

    // Soft circular star sprite texture so stars are round, not square pixels
    const starCanvas = document.createElement("canvas");
    starCanvas.width = 32;
    starCanvas.height = 32;
    const sCtx = starCanvas.getContext("2d");
    if (sCtx) {
      const sg = sCtx.createRadialGradient(16, 16, 0, 16, 16, 16);
      sg.addColorStop(0, "rgba(255,255,255,1)");
      sg.addColorStop(0.25, "rgba(255,255,255,0.85)");
      sg.addColorStop(0.6, "rgba(255,255,255,0.18)");
      sg.addColorStop(1, "rgba(255,255,255,0)");
      sCtx.fillStyle = sg;
      sCtx.fillRect(0, 0, 32, 32);
    }
    const starTex = new THREE.CanvasTexture(starCanvas);

    const starMat = new THREE.PointsMaterial({
      size: 0.75,
      sizeAttenuation: true,
      map: starTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Subtle sunlight + faint ambient space fill (no visible Sun sprite)
    const ambient = new THREE.AmbientLight(0x1e293b, 0.35);
    scene.add(ambient);

    const sunLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
    sunLight.position.set(-14, 6, 4);
    scene.add(sunLight);

    // Thin, faint lunar orbit ring behind the Moon
    const orbitPoints: THREE.Vector3[] = [];
    const orbitSteps = 128;
    const rx = 6.2;
    const ry = 2.1;
    const rz = 4.2;
    for (let i = 0; i <= orbitSteps; i++) {
      const a = (i / orbitSteps) * Math.PI * 2;
      orbitPoints.push(new THREE.Vector3(Math.cos(a) * rx, Math.sin(a) * ry + 1.0, Math.sin(a) * rz - 5.5));
    }
    const orbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPoints);
    const orbitMat = new THREE.LineBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    const orbitRing = new THREE.LineLoop(orbitGeo, orbitMat);
    scene.add(orbitRing);

    // Real 3D textured Moon orbiting slowly around center
    const textureLoader = new THREE.TextureLoader();
    const moonTex = textureLoader.load(moonTextureUrl);
    moonTex.colorSpace = THREE.SRGBColorSpace;
    const moonGeo = new THREE.SphereGeometry(0.58, 48, 48);
    const moonMat = new THREE.MeshStandardMaterial({
      map: moonTex,
      roughness: 0.95,
      metalness: 0.0,
    });
    const moon = new THREE.Mesh(moonGeo, moonMat);
    scene.add(moon);

    // Real-time lunar phase angle based on synodic month (29.53058867 days)
    // Reference New Moon: 2000-01-06T18:14:00Z
    const SYNODIC_MS = 29.53058867 * 24 * 60 * 60 * 1000;
    const NEW_MOON_EPOCH_MS = Date.UTC(2000, 0, 6, 18, 14, 0);
    const getRealMoonAngle = () => {
      const elapsed = Date.now() - NEW_MOON_EPOCH_MS;
      const phase = ((elapsed % SYNODIC_MS) + SYNODIC_MS) % SYNODIC_MS;
      return (phase / SYNODIC_MS) * Math.PI * 2;
    };

    let raf = 0;
    let last = performance.now();
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    const placeMoon = (a: number) => {
      const rx = 6.2;
      const ry = 2.1;
      const rz = 4.2;
      moon.position.set(Math.cos(a) * rx, Math.sin(a) * ry + 1.0, Math.sin(a) * rz - 5.5);
      // Tidally locked gentle real-time orientation
      moon.rotation.y = -a;
    };
    placeMoon(getRealMoonAngle());

    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      if (!reduce) {
        // Ultra-subtle base drift
        stars.rotation.y += dt * 0.001;
        placeMoon(getRealMoonAngle());
      }
      // Smooth 3D parallax synced with MapLibre Earth rotation/tilt
      const cam = cameraRef?.current;
      if (cam) {
        const targetYaw = ((cam.lng + cam.bearing * 0.5) * Math.PI) / 180;
        const targetPitch = ((cam.lat * 0.35 + (cam.pitch - 45) * 0.4) * Math.PI) / 180;
        camera.position.x += (Math.sin(targetYaw * 0.25) * 1.4 - camera.position.x) * 0.08;
        camera.position.y += (Math.sin(targetPitch * 0.4) * 1.1 - camera.position.y) * 0.08;
        camera.lookAt(0, 0, -4);
      }
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(animate);

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      starGeo.dispose();
      starMat.dispose();
      starTex.dispose();
      moonGeo.dispose();
      moonMat.dispose();
      moonTex.dispose();
      orbitGeo.dispose();
      orbitMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-500"
      style={{ opacity }}
    />
  );
}
