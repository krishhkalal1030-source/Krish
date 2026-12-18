import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { THEMES } from "../lib/constants";
import type { Suit3DState, SuitAction, ThemeName } from "../types";

interface SuitLab3DProps {
  suitState: Suit3DState;
  asleep: boolean;
  statusMessage: string;
  isError: boolean;
  onAction: (action: SuitAction) => void;
  onColorChange: (color: ThemeName) => void;
  onViewChange: (view: number, rot: boolean) => void;
  onZoomChange: (dist: number) => void;
  onOpen2D: () => void;
}

interface SuitPart {
  mesh: THREE.Mesh;
  edges: THREE.LineSegments;
  home: THREE.Vector3;
  scattered: THREE.Vector3;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
  spin: number;
}

const SUIT_BUTTONS: Array<{ label: string; action: SuitAction }> = [
  { label: "Suit Open", action: "open" },
  { label: "Suit Close", action: "close" },
  { label: "Suit On", action: "on" },
  { label: "Suit Off", action: "off" },
  { label: "Start Assistant", action: "start" },
  { label: "Stop Assistant", action: "stop" },
  { label: "Reset Suit", action: "reset" },
  { label: "3D Rotate", action: "rot" },
  { label: "Zoom In", action: "zin" },
  { label: "Zoom Out", action: "zout" },
  { label: "Front View", action: "front" },
  { label: "Back View", action: "back" },
];

const _accentColor = new THREE.Color();
const _whiteColor = new THREE.Color(1, 1, 1);

function detectSoftwareGl(): boolean {
  try {
    const testCanvas = document.createElement("canvas");
    const gl = testCanvas.getContext("webgl2") || testCanvas.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const SuitLab3D: React.FC<SuitLab3DProps> = ({
  suitState,
  asleep,
  statusMessage,
  isError,
  onAction,
  onColorChange,
  onViewChange,
  onZoomChange,
  onOpen2D,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef(suitState);
  const callbacksRef = useRef({ onViewChange, onZoomChange });
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    stateRef.current = suitState;
  }, [suitState]);

  useEffect(() => {
    callbacksRef.current = { onViewChange, onZoomChange };
  }, [onViewChange, onZoomChange]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let frameId = 0;
    let disposed = false;
    let renderer: THREE.WebGLRenderer | null = null;
    const disposables: Array<{ dispose: () => void }> = [];

    try {
      const isSoftwareGl = detectSoftwareGl();
      const canvas = document.createElement("canvas");
      canvas.className = "w-full h-full block touch-none cursor-grab active:cursor-grabbing";
      container.innerHTML = "";
      container.appendChild(canvas);

      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: "high-performance",
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
      );
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(0x020810, 0.035);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      disposables.push(envTex);
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60);

      const hemiLight = new THREE.HemisphereLight(0x88ccff, 0x051018, 0.8);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(0xfff4e8, 1.15);
      keyLight.position.set(3, 6, 5);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      scene.add(keyLight);

      const initialHex = THEMES[stateRef.current.color] || THEMES.blue;
      const rimLight = new THREE.PointLight(initialHex, 1.5, 25);
      rimLight.position.set(-3, 2, -3);
      scene.add(rimLight);

      const wireMat = new THREE.MeshBasicMaterial({
        color: initialHex,
        wireframe: true,
        transparent: true,
        opacity: 0.28,
      });
      const eyeMat = new THREE.MeshBasicMaterial({
        color: initialHex,
        transparent: true,
      });
      const emblemMat = new THREE.MeshBasicMaterial({
        color: initialHex,
        transparent: true,
      });
      disposables.push(wireMat, eyeMat, emblemMat);

      const suitGroup = new THREE.Group();
      suitGroup.position.y = -0.78;
      scene.add(suitGroup);

      const parts: SuitPart[] = [];
      const cylGeo = (rt: number, rb: number, h: number) =>
        new THREE.CylinderGeometry(rt, rb, h, 16);
      const sphGeo = (r: number) => new THREE.SphereGeometry(r, 20, 14);

      const addPart = (
        geo: THREE.BufferGeometry,
        x: number,
        y: number,
        z: number,
        sx: number,
        sy: number,
        sz: number,
        rz = 0
      ) => {
        disposables.push(geo);
        const home = new THREE.Vector3(x, y, z);
        const plateMat = new THREE.MeshStandardMaterial({
          color: 0x0b1626,
          metalness: 0.85,
          roughness: 0.26,
          transparent: true,
          emissive: new THREE.Color(initialHex),
          emissiveIntensity: 0,
        });
        const edgeGeo = new THREE.EdgesGeometry(geo, 30);
        const edgeMat = new THREE.LineBasicMaterial({
          color: initialHex,
          transparent: true,
        });
        disposables.push(plateMat, edgeGeo, edgeMat);

        const mesh = new THREE.Mesh(geo, plateMat);
        mesh.castShadow = !isSoftwareGl;
        const edges = new THREE.LineSegments(edgeGeo, edgeMat);
        mesh.add(edges);

        const wireMesh = new THREE.Mesh(geo, wireMat);
        wireMesh.position.copy(home);
        wireMesh.scale.set(sx * 0.9, sy * 0.9, sz * 0.9);
        wireMesh.rotation.z = rz;
        suitGroup.add(wireMesh, mesh);

        const scatterDir = new THREE.Vector3(
          Math.random() - 0.5,
          Math.random() * 0.8,
          Math.random() - 0.5
        )
          .normalize()
          .multiplyScalar(2.2 + Math.random() * 1.6);

        parts.push({
          mesh,
          edges,
          home,
          scattered: home.clone().add(scatterDir),
          rz,
          sx,
          sy,
          sz,
          spin: (Math.random() - 0.5) * 4,
        });
        return mesh;
      };

      // Head & glowing lenses
      const head = addPart(sphGeo(0.5), 0, 2.6, 0, 1, 1.18, 1);
      const eyePlane = new THREE.PlaneGeometry(0.26, 0.12);
      disposables.push(eyePlane);
      [
        [-0.2, 1],
        [0.2, -1],
      ].forEach(([ex, k]) => {
        const lens = new THREE.Mesh(eyePlane, eyeMat);
        lens.position.set(ex, 0.08, 0.47);
        lens.rotation.z = k * 0.28;
        head.add(lens);
      });

      // Torso & chest emblem
      const torso = addPart(
        new THREE.CylinderGeometry(0.66, 0.46, 1.3, 16),
        0,
        1.5,
        0,
        1,
        1,
        0.62
      );
      const emblemGroup = new THREE.Group();
      emblemGroup.position.set(0, 0.25, 0.62);
      const embCoreGeo = sphGeo(0.07);
      const embLegGeo = new THREE.BoxGeometry(0.3, 0.015, 0.015);
      disposables.push(embCoreGeo, embLegGeo);
      emblemGroup.add(new THREE.Mesh(embCoreGeo, emblemMat));
      for (let i = 0; i < 8; i++) {
        const leg = new THREE.Mesh(embLegGeo, emblemMat);
        const side = i < 4 ? 1 : -1;
        leg.position.set(side * 0.18, ((i % 4) - 1.5) * 0.07, 0);
        leg.rotation.z = side * ((i % 4) - 1.5) * 0.35;
        emblemGroup.add(leg);
      }
      torso.add(emblemGroup);

      // Pelvis
      addPart(cylGeo(0.46, 0.5, 0.45), 0, 0.72, 0, 1, 1, 0.65);

      // Bilateral arms & legs
      [-1, 1].forEach((d) => {
        addPart(sphGeo(0.25), d * 0.86, 2.05, 0, 1, 1, 1);
        addPart(cylGeo(0.17, 0.14, 0.85), d * 0.98, 1.6, 0, 1, 1, 1, d * 0.1);
        addPart(cylGeo(0.14, 0.11, 0.8), d * 1.1, 0.8, 0, 1, 1, 1, d * 0.06);
        addPart(sphGeo(0.16), d * 1.14, 0.3, 0, 1, 1, 1);
        addPart(cylGeo(0.24, 0.19, 1), d * 0.27, 0, 0, 1, 1, 0.9);
        addPart(cylGeo(0.19, 0.13, 1), d * 0.27, -1, 0, 1, 1, 0.9);
        addPart(new THREE.BoxGeometry(0.3, 0.15, 0.55), d * 0.27, -1.58, 0.1, 1, 1, 1);
      });

      // Pedestal disc + ring + scan torus + floor grid
      const discGeo = new THREE.CylinderGeometry(2, 2, 0.06, 48);
      const discMat = new THREE.MeshStandardMaterial({
        color: 0x061018,
        metalness: 0.9,
        roughness: 0.25,
      });
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.position.y = -2.47;
      disc.receiveShadow = !isSoftwareGl;
      scene.add(disc);

      const ringGeo = new THREE.TorusGeometry(2, 0.03, 8, 64);
      const ringMat = new THREE.MeshBasicMaterial({ color: initialHex });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = Math.PI / 2;
      ringMesh.position.y = -2.43;
      scene.add(ringMesh);

      const scanGeo = new THREE.TorusGeometry(1.5, 0.02, 8, 64);
      const scanMat = new THREE.MeshBasicMaterial({
        color: initialHex,
        transparent: true,
        opacity: 0.7,
      });
      const scanMesh = new THREE.Mesh(scanGeo, scanMat);
      scanMesh.rotation.x = Math.PI / 2;
      scene.add(scanMesh);

      const grid = new THREE.GridHelper(8, 16, 0x19f2e6, 0x0a4a55);
      grid.position.y = -2.5;
      const gridMat = grid.material as THREE.Material;
      gridMat.transparent = true;
      gridMat.opacity = 0.25;
      scene.add(grid);
      disposables.push(discGeo, discMat, ringGeo, ringMat, scanGeo, scanMat, gridMat);

      // Assembly holographic particles
      const N = 500;
      const pp = new Float32Array(N * 3);
      const basePts: THREE.Vector3[] = [];
      const tgtPts: THREE.Vector3[] = [];
      for (let i = 0; i < N; i++) {
        const q = parts[i % parts.length];
        const rnd = () => Math.random() - 0.5;
        basePts.push(q.home.clone().add(new THREE.Vector3(rnd() * 0.6, rnd() * 0.6, rnd() * 0.5)));
        tgtPts.push(q.scattered.clone().add(new THREE.Vector3(rnd(), rnd(), rnd())));
      }
      const ptsGeo = new THREE.BufferGeometry();
      ptsGeo.setAttribute("position", new THREE.BufferAttribute(pp, 3));
      const ptsMat = new THREE.PointsMaterial({
        size: 0.07,
        color: initialHex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pts = new THREE.Points(ptsGeo, ptsMat);
      pts.frustumCulled = false;
      suitGroup.add(pts);

      // Ambient holographic dust
      const dn = 120;
      const dp = new Float32Array(dn * 3);
      for (let i = 0; i < dn; i++) {
        dp[i * 3] = (Math.random() - 0.5) * 6;
        dp[i * 3 + 1] = Math.random() * 5 - 2.4;
        dp[i * 3 + 2] = (Math.random() - 0.5) * 6;
      }
      const dustGeo = new THREE.BufferGeometry();
      dustGeo.setAttribute("position", new THREE.BufferAttribute(dp, 3));
      const dustMat = new THREE.PointsMaterial({
        size: 0.04,
        color: initialHex,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      });
      const dust = new THREE.Points(dustGeo, dustMat);
      dust.frustumCulled = false;
      scene.add(dust);
      disposables.push(ptsGeo, ptsMat, dustGeo, dustMat);

      let lastColor = "";
      const syncColor = (themeKey: ThemeName) => {
        if (lastColor === themeKey) return;
        lastColor = themeKey;
        const hex = THEMES[themeKey] || THEMES.blue;
        _accentColor.set(hex);
        rimLight.color.copy(_accentColor);
        [ptsMat, dustMat, ringMat, scanMat, emblemMat, wireMat].forEach((m) =>
          m.color.copy(_accentColor)
        );
        parts.forEach((p) => {
          (p.mesh.material as THREE.MeshStandardMaterial).emissive.copy(_accentColor);
          (p.edges.material as THREE.LineBasicMaterial).color.copy(_accentColor);
        });
      };

      let t = stateRef.current.open ? 1 : 0;
      let glow = stateRef.current.on ? 1 : 0.15;
      let ry = stateRef.current.view;
      let dist = stateRef.current.dist;
      let drag = false;
      let lastW = 0;
      let lastH = 0;
      let fr = 0;
      let pinchDist = 0;
      const pointers = new Map<number, [number, number]>();
      const easeInOut = (x: number) =>
        x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;

      const getPinch = () => {
        const arr = Array.from(pointers.values());
        return Math.hypot(arr[0][0] - arr[1][0], arr[0][1] - arr[1][1]);
      };

      const onPointerDown = (e: PointerEvent) => {
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
        pointers.set(e.pointerId, [e.clientX, e.clientY]);
        drag = true;
        if (pointers.size === 2) pinchDist = getPinch();
      };

      const onPointerMove = (e: PointerEvent) => {
        const prev = pointers.get(e.pointerId);
        if (!prev) return;
        if (pointers.size === 2) {
          pointers.set(e.pointerId, [e.clientX, e.clientY]);
          const d = getPinch();
          if (pinchDist > 0) {
            const nextDist = Math.max(
              3.5,
              Math.min(14, stateRef.current.dist * (pinchDist / d))
            );
            callbacksRef.current.onZoomChange(nextDist);
          }
          pinchDist = d;
        } else {
          ry += (e.clientX - prev[0]) * 0.01;
          pointers.set(e.pointerId, [e.clientX, e.clientY]);
          callbacksRef.current.onViewChange(ry, false);
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        pointers.delete(e.pointerId);
        if (pointers.size === 0) drag = false;
        pinchDist = 0;
      };

      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        const nextDist = Math.max(
          3.5,
          Math.min(14, stateRef.current.dist * (1 + e.deltaY * 0.001))
        );
        callbacksRef.current.onZoomChange(nextDist);
      };

      const onContextLost = (e: Event) => {
        e.preventDefault();
        setWebglError("3D rendering context was paused. Close and reopen Suit Lab to restore.");
      };

      canvas.addEventListener("pointerdown", onPointerDown);
      canvas.addEventListener("pointermove", onPointerMove);
      canvas.addEventListener("pointerup", onPointerUp);
      canvas.addEventListener("pointercancel", onPointerUp);
      canvas.addEventListener("wheel", onWheel, { passive: false });
      canvas.addEventListener("webglcontextlost", onContextLost);

      const afterDraw = (cb: () => void) => {
        if (!renderer || disposed) return;
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== "function") {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (st === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      const clock = new THREE.Clock();

      const tick = () => {
        if (disposed || !renderer) return;
        const delta = Math.min(clock.getDelta(), 0.05);
        const cur = stateRef.current;
        syncColor(cur.color);

        const w = container.clientWidth;
        const h = container.clientHeight || 340;
        if (w > 0 && (w !== lastW || h !== lastH)) {
          lastW = w;
          lastH = h;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
        }

        fr++;
        const step = delta * 0.72;
        const targetT = cur.open ? 1 : 0;
        t += Math.max(-step, Math.min(step, targetT - t));
        glow = THREE.MathUtils.damp(glow, cur.on ? 1 : 0.15, 5, delta);

        if (cur.rot && !drag) {
          ry += delta * 0.72;
        } else if (!drag) {
          let diff = cur.view - ry;
          diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          ry += diff * Math.min(1, delta * 6);
        }

        suitGroup.rotation.y = ry;
        dist = THREE.MathUtils.damp(dist, cur.dist, 6, delta);
        camera.position.set(0, 0.5 + dist * 0.08, dist);
        camera.lookAt(0, 0.1, 0);

        parts.forEach((p, i) => {
          const e = easeInOut(Math.max(0, Math.min(1, t * 1.5 - i * 0.03)));
          const mat = p.mesh.material as THREE.MeshStandardMaterial;
          const k = 0.55 + 0.45 * e;
          p.mesh.position.lerpVectors(p.scattered, p.home, e);
          p.mesh.rotation.set(0, p.spin * (1 - e), p.rz);
          p.mesh.scale.set(p.sx * k, p.sy * k, p.sz * k);
          mat.opacity = e;
          mat.emissiveIntensity = glow * 0.35;
          (p.edges.material as THREE.LineBasicMaterial).opacity = e * (0.5 + 0.5 * glow);
          p.mesh.visible = e > 0.01;
        });

        const eyeE = easeInOut(Math.max(0, Math.min(1, t * 1.5)));
        eyeMat.opacity = eyeE * (0.35 + 0.65 * glow);
        eyeMat.color.copy(_accentColor).lerp(_whiteColor, glow);
        emblemMat.opacity = (parts[1].mesh.material as THREE.MeshStandardMaterial).opacity;

        const burst = Math.sin(Math.PI * t);
        ptsMat.opacity = burst * (0.4 + 0.6 * glow);
        if (t > 0 && t < 1) {
          const et = easeInOut(t);
          for (let i = 0; i < N; i++) {
            const a = tgtPts[i];
            const c = basePts[i];
            pp[i * 3] = a.x + (c.x - a.x) * et;
            pp[i * 3 + 1] = a.y + (c.y - a.y) * et;
            pp[i * 3 + 2] = a.z + (c.z - a.z) * et;
          }
          ptsGeo.attributes.position.needsUpdate = true;
        }

        scanMesh.position.y = -2.3 + ((fr * 0.008) % 1) * 5.2;
        scanMat.opacity = 0.7 * glow;
        rimLight.intensity = 0.6 + glow;
        ringMat.opacity = 1;

        for (let i = 0; i < dn; i++) {
          dp[i * 3 + 1] += delta * 0.25;
          if (dp[i * 3 + 1] > 2.6) dp[i * 3 + 1] = -2.4;
        }
        dustGeo.attributes.position.needsUpdate = true;

        renderer.render(scene, camera);
        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
      tick();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        canvas.removeEventListener("pointerdown", onPointerDown);
        canvas.removeEventListener("pointermove", onPointerMove);
        canvas.removeEventListener("pointerup", onPointerUp);
        canvas.removeEventListener("pointercancel", onPointerUp);
        canvas.removeEventListener("wheel", onWheel);
        canvas.removeEventListener("webglcontextlost", onContextLost);
        disposables.forEach((d) => d.dispose());
        renderer?.dispose();
      };
    } catch (err) {
      setWebglError(
        err instanceof Error ? err.message : "3D viewer is unavailable in this browser."
      );
      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        renderer?.dispose();
      };
    }
  }, []);

  const viewLabel = suitState.rot
    ? "Rotating"
    : Math.cos(suitState.view) > 0.7
      ? "Front"
      : Math.cos(suitState.view) < -0.7
        ? "Back"
        : "Custom";

  const isActiveBtn = (action: SuitAction): boolean => {
    switch (action) {
      case "open":
        return suitState.open;
      case "close":
        return !suitState.open;
      case "on":
        return suitState.on;
      case "off":
        return !suitState.on;
      case "start":
        return !asleep;
      case "stop":
        return asleep;
      case "rot":
        return suitState.rot;
      case "front":
        return !suitState.rot && Math.cos(suitState.view) > 0.7;
      case "back":
        return !suitState.rot && Math.cos(suitState.view) < -0.7;
      default:
        return false;
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#7f94ab] tabular-nums">
        <span className={suitState.open ? "text-[#19f2e6]" : ""}>
          Suit: {suitState.open ? "Assembled" : "Dispersed"}
        </span>
        <span aria-hidden="true">·</span>
        <span className={suitState.on ? "text-[#19f2e6]" : ""}>
          Interface: {suitState.on ? "ON" : "OFF"}
        </span>
        <span aria-hidden="true">·</span>
        <span className={!asleep ? "text-[#19f2e6]" : ""}>
          Assistant: {asleep ? "Stopped" : "Active"}
        </span>
        <span aria-hidden="true">·</span>
        <span className={suitState.rot ? "text-[#19f2e6]" : ""}>View: {viewLabel}</span>
      </div>

      {webglError ? (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-6 text-center text-sm text-rose-200">
          3D viewer unavailable: {webglError}
        </div>
      ) : (
        <div
          ref={mountRef}
          className="w-full h-[320px] sm:h-[380px] rounded-2xl border border-[#19f2e6]/30 overflow-hidden"
          style={{
            background:
              "radial-gradient(70% 60% at 50% 45%, rgba(0, 110, 200, 0.25), #000000 78%)",
          }}
        />
      )}

      <p className={`text-sm min-h-[20px] ${isError ? "text-rose-400" : "text-[#19f2e6]"}`}>
        {statusMessage}
      </p>

      <div className="grid grid-cols-3 gap-2">
        {SUIT_BUTTONS.map((btn) => {
          const active = isActiveBtn(btn.action);
          return (
            <button
              key={btn.action}
              type="button"
              onClick={() => onAction(btn.action)}
              className={`min-h-[44px] px-2 py-2.5 rounded-xl border text-xs font-display tracking-wide transition-colors whitespace-nowrap truncate ${
                active
                  ? "border-[#19f2e6] bg-[#19f2e6]/15 text-[#19f2e6] shadow-[0_0_12px_rgba(25,242,230,0.25)]"
                  : "border-[#19f2e6]/25 bg-[#004650]/30 text-[#e8f6ff] hover:border-[#19f2e6]/60"
              }`}
            >
              {btn.label}
            </button>
          );
        })}
      </div>

      <div>
        <p className="text-xs text-[#7f94ab] mb-2">Armor Color</p>
        <div className="grid grid-cols-5 gap-2">
          {(Object.keys(THEMES) as ThemeName[]).map((colorKey) => (
            <button
              key={colorKey}
              type="button"
              onClick={() => onColorChange(colorKey)}
              className={`min-h-[44px] rounded-xl border text-xs capitalize transition-colors ${
                suitState.color === colorKey
                  ? "border-[#19f2e6] bg-[#19f2e6]/15 text-[#19f2e6]"
                  : "border-[#19f2e6]/25 bg-[#004650]/30 text-[#e8f6ff] hover:border-[#19f2e6]/60"
              }`}
            >
              {colorKey}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={onOpen2D}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-[#19f2e6]/30 bg-[#004650]/35 text-sm text-[#19f2e6] hover:border-[#19f2e6]/70 transition-colors"
        >
          Switch to 2D Suit Lab
        </button>
        <span className="text-xs text-[#7f94ab]">
          Digital avatar for visualization only, not protective equipment.
        </span>
      </div>
    </div>
  );
};
