import React, { useEffect, useRef, useState } from "react";
import type { ActiveView, HealthInfo, OrbState } from "../types";

interface HudDashboardProps {
  orbState: OrbState;
  health: HealthInfo | null;
  city: string;
  onSaveCity: (city: string) => void;
  onNavigate: (view: ActiveView) => void;
  onTriggerVoice: () => void;
}

interface WeatherData {
  city: string;
  temp: string;
  cond: string;
  hum: string;
  wind: string;
}

export const HudDashboard: React.FC<HudDashboardProps> = ({
  orbState,
  health,
  city,
  onSaveCity,
  onNavigate,
  onTriggerVoice,
}) => {
  const waveCanvasRef = useRef<HTMLCanvasElement>(null);
  const orbStateRef = useRef(orbState);

  const [ramPct, setRamPct] = useState(50);
  const [ramLabel, setRamLabel] = useState("Checking…");
  const [online, setOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [batteryPct, setBatteryPct] = useState<number | null>(null);
  const [batteryStatus, setBatteryStatus] = useState("Checking…");

  const [cityDraft, setCityDraft] = useState(city);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  useEffect(() => {
    orbStateRef.current = orbState;
  }, [orbState]);

  useEffect(() => {
    setCityDraft(city);
  }, [city]);

  useEffect(() => {
    const perf = performance as Performance & {
      memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
    };
    const nav = navigator as Navigator & { deviceMemory?: number };

    if (perf.memory) {
      const pct = Math.round((perf.memory.usedJSHeapSize / perf.memory.jsHeapSizeLimit) * 100);
      setRamPct(pct);
      setRamLabel(`${pct}% used`);
    } else {
      setRamPct(50);
      setRamLabel(nav.deviceMemory ? `${nav.deviceMemory} GB device` : "Browser limited");
    }

    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    const t0 = performance.now();
    fetch("/api/health", { cache: "no-store" })
      .then(() => {
        setPingMs(Math.round(performance.now() - t0));
      })
      .catch(() => setPingMs(null));

    const navBat = navigator as Navigator & {
      getBattery?: () => Promise<{ level: number; charging: boolean }>;
    };
    if (navBat.getBattery) {
      navBat
        .getBattery()
        .then((b) => {
          const pct = Math.round(b.level * 100);
          setBatteryPct(pct);
          setBatteryStatus(b.charging ? "Charging" : pct >= 100 ? "Fully charged" : "On battery");
        })
        .catch(() => setBatteryStatus("Not available in this browser"));
    } else {
      setBatteryStatus("Not available in this browser");
    }

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const pts = Array(80).fill(35);
    let y = 35;
    let timer = 0;

    const draw = () => {
      const active = orbStateRef.current === "speak" || orbStateRef.current === "listen";
      const amp = active ? 16 : 4;
      y = Math.max(10, Math.min(60, y + (Math.random() - 0.5) * amp));
      pts.push(y);
      pts.shift();

      ctx.clearRect(0, 0, 320, 70);
      ctx.strokeStyle = "#19f2e6";
      ctx.lineWidth = 2;
      ctx.beginPath();
      pts.forEach((v, i) => {
        if (i === 0) ctx.moveTo(0, v);
        else ctx.lineTo(i * 4, v);
      });
      ctx.stroke();

      timer = window.setTimeout(draw, 90);
    };

    draw();
    return () => window.clearTimeout(timer);
  }, []);

  const loadWeather = async (targetCity: string) => {
    const clean = targetCity.trim();
    if (!clean) {
      setWeatherError("Enter a city name first.");
      return;
    }
    onSaveCity(clean);
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const res = await fetch("/api/weather", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ city: clean }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Weather unavailable");
      }
      setWeather(data as WeatherData);
    } catch (err) {
      setWeatherError(
        err instanceof Error ? err.message : "Could not load weather right now."
      );
    } finally {
      setWeatherLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* System Status */}
        <div className="rounded-2xl border border-[#19f2e6]/30 bg-[#002832]/35 p-4 space-y-3">
          <h3 className="font-display text-sm font-bold tracking-wider text-[#19f2e6]">
            System Status
          </h3>

          <div className="space-y-2 text-xs">
            <div className="rounded-xl border border-[#19f2e6]/20 p-2.5">
              <div className="flex justify-between text-[#19f2e6] mb-1.5">
                <span>RAM Usage</span>
                <span className="tabular-nums text-[#7f94ab]">{ramLabel}</span>
              </div>
              <div className="h-2 rounded bg-[#19f2e6]/15 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#0a8cff] to-[#19f2e6] transition-all duration-500"
                  style={{ width: `${ramPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-[#19f2e6]/20 p-2.5">
              <div className="flex justify-between text-[#19f2e6] mb-1.5">
                <span>Internet & AI Core</span>
                <span className="text-[#7f94ab]">
                  {online ? "Connected" : "Offline"} ·{" "}
                  {health?.aiReady ? "AI Ready" : "AI Unconfigured"}
                </span>
              </div>
              <div className="h-2 rounded bg-[#19f2e6]/15 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#0a8cff] to-[#19f2e6] transition-all duration-500"
                  style={{ width: online ? "100%" : "0%" }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-[#19f2e6]/20 p-2.5">
              <div className="flex justify-between text-[#19f2e6] mb-1.5">
                <span>Server Ping</span>
                <span className="tabular-nums text-[#7f94ab]">
                  {pingMs !== null ? `${pingMs} ms` : "Not available"}
                </span>
              </div>
              <div className="h-2 rounded bg-[#19f2e6]/15 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#0a8cff] to-[#19f2e6] transition-all duration-500"
                  style={{
                    width: pingMs !== null ? `${Math.min(100, Math.max(8, pingMs / 3))}%` : "0%",
                  }}
                />
              </div>
            </div>
          </div>

          <canvas
            ref={waveCanvasRef}
            width={320}
            height={70}
            className="w-full h-[64px] rounded-xl border border-[#19f2e6]/15 bg-black/40"
          />
        </div>

        {/* Battery & Weather */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#19f2e6]/30 bg-[#002832]/35 p-4">
            <h3 className="font-display text-sm font-bold tracking-wider text-[#19f2e6] mb-2">
              Battery
            </h3>
            <div className="font-display text-4xl font-bold text-[#cfe8ff] tabular-nums">
              {batteryPct !== null ? `${batteryPct}%` : "—"}
            </div>
            <div className="h-7 rounded-full border-2 border-[#234] bg-[#0a1830] overflow-hidden my-2">
              <div
                className="h-full bg-gradient-to-r from-[#0a8cff] to-[#19f2e6] transition-all duration-500"
                style={{ width: `${batteryPct ?? 0}%` }}
              />
            </div>
            <p className="text-xs text-[#7f94ab]">{batteryStatus}</p>
          </div>

          <div className="rounded-2xl border border-[#19f2e6]/30 bg-[#002832]/35 p-4 space-y-3">
            <h3 className="font-display text-sm font-bold tracking-wider text-[#19f2e6]">
              Weather
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadWeather(cityDraft);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={cityDraft}
                onChange={(e) => setCityDraft(e.target.value)}
                placeholder="Enter city (e.g. Mumbai)"
                className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#19f2e6]/30 bg-black/50 text-sm text-[#e8f6ff] focus:outline-none focus:border-[#19f2e6]"
              />
              <button
                type="submit"
                disabled={weatherLoading}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-[#19f2e6]/40 bg-[#004650]/50 text-xs font-display text-[#19f2e6] hover:border-[#19f2e6] disabled:opacity-50 whitespace-nowrap"
              >
                {weatherLoading ? "Loading…" : "Fetch"}
              </button>
            </form>

            {weatherError && <p className="text-xs text-rose-400">{weatherError}</p>}

            {weather && (
              <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                <div className="rounded-lg bg-black/35 p-2">
                  <span className="text-[#7f94ab] block">Temperature</span>
                  <span className="text-[#e8f6ff] font-semibold">{weather.temp}</span>
                </div>
                <div className="rounded-lg bg-black/35 p-2">
                  <span className="text-[#7f94ab] block">Condition</span>
                  <span className="text-[#e8f6ff] font-semibold">{weather.cond}</span>
                </div>
                <div className="rounded-lg bg-black/35 p-2">
                  <span className="text-[#7f94ab] block">Humidity</span>
                  <span className="text-[#e8f6ff] font-semibold">{weather.hum}</span>
                </div>
                <div className="rounded-lg bg-black/35 p-2">
                  <span className="text-[#7f94ab] block">Wind Speed</span>
                  <span className="text-[#e8f6ff] font-semibold">{weather.wind}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Globe & Radar */}
      <div className="grid grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[#19f2e6]/25 bg-[#002832]/25 p-4 text-center">
          <div className="earth-globe w-24 h-24 rounded-full mx-auto border border-[#19f2e6]/35 relative overflow-hidden" />
          <p className="text-xs text-[#19f2e6] mt-2">Earth Telemetry</p>
        </div>
        <div className="rounded-2xl border border-[#19f2e6]/25 bg-[#002832]/25 p-4 text-center">
          <div className="radar-scope w-24 h-24 rounded-full mx-auto border border-[#19f2e6]/35 relative overflow-hidden" />
          <p className="text-xs text-[#19f2e6] mt-2">Voice Signal Radar</p>
        </div>
      </div>

      {/* Quick Launchers */}
      <div>
        <p className="text-xs text-[#7f94ab] mb-2">Quick Modules</p>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onNavigate("vis")}
            className="min-h-[44px] rounded-xl border border-[#19f2e6]/30 bg-[#004650]/35 text-xs text-[#e8f6ff] hover:border-[#19f2e6]"
          >
            Vision
          </button>
          <button
            type="button"
            onClick={onTriggerVoice}
            className="min-h-[44px] rounded-xl border border-[#19f2e6]/30 bg-[#004650]/35 text-xs text-[#e8f6ff] hover:border-[#19f2e6]"
          >
            Voice
          </button>
          <button
            type="button"
            onClick={() => onNavigate("suit")}
            className="min-h-[44px] rounded-xl border border-[#19f2e6]/30 bg-[#004650]/35 text-xs text-[#e8f6ff] hover:border-[#19f2e6]"
          >
            3D Suit
          </button>
          <button
            type="button"
            onClick={() => onNavigate("apps")}
            className="min-h-[44px] rounded-xl border border-[#19f2e6]/30 bg-[#004650]/35 text-xs text-[#e8f6ff] hover:border-[#19f2e6]"
          >
            Apps
          </button>
          <button
            type="button"
            onClick={() => onNavigate("task")}
            className="min-h-[44px] rounded-xl border border-[#19f2e6]/30 bg-[#004650]/35 text-xs text-[#e8f6ff] hover:border-[#19f2e6]"
          >
            Tasks
          </button>
          <button
            type="button"
            onClick={() => onNavigate("set")}
            className="min-h-[44px] rounded-xl border border-[#19f2e6]/30 bg-[#004650]/35 text-xs text-[#e8f6ff] hover:border-[#19f2e6]"
          >
            Settings
          </button>
        </div>
      </div>
    </div>
  );
};
