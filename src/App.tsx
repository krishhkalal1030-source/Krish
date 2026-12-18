import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BatteryCharging,
  Camera,
  CloudSun,
  Clock,
  Globe,
  LayoutGrid,
  Mic,
  MicOff,
  Power,
  Send,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { HudDashboard } from "./components/HudDashboard";
import { MissionControlModal } from "./components/MissionControlModal";
import { ReactorOrb } from "./components/ReactorOrb";
import { AppsModal, SettingsModal, SpiderVisionModal } from "./components/SecondaryModals";
import { SuitLab2D } from "./components/SuitLab2D";
import { SuitLab3D } from "./components/SuitLab3D";
import { APPS, MODES, QUICK_COMMANDS, THEMES, store } from "./lib/constants";
import { evaluateMathExpression } from "./lib/mathEval";
import {
  createSpeechRecognition,
  playTimerBeep,
  speakText,
  stopSpeech,
  type SpeechRecognitionLike,
} from "./lib/speech";
import type {
  ActiveTimer,
  ActiveView,
  ChatLink,
  ChatMessage,
  HealthInfo,
  OrbState,
  SourceLink,
  Suit2DConfig,
  Suit3DState,
  SuitAction,
  TaskItem,
  ThemeName,
} from "./types";

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function fileToBase64(file: File): Promise<{ data: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const commaIdx = result.indexOf(",");
      if (commaIdx < 0) {
        reject(new Error("Could not read image data"));
        return;
      }
      resolve({
        data: result.slice(commaIdx + 1),
        mimeType: file.type || "image/jpeg",
      });
    };
    reader.onerror = () => reject(new Error("Failed to read image file"));
    reader.readAsDataURL(file);
  });
}

const INITIAL_MESSAGE: ChatMessage = {
  id: "welcome",
  who: "ai",
  text: "Krishh online, Krish. Type a command or tap the mic. Try “timer 5 minutes”, “calculate 128*7”, or just ask me anything.",
};

export default function App() {
  const [themeName, setThemeName] = useState<ThemeName>(() =>
    store.get<ThemeName>("theme", "blue")
  );
  const [modeIndex, setModeIndex] = useState<number>(() => store.get<number>("mode", 0));
  const [webSearch, setWebSearch] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [rememberChat, setRememberChat] = useState<boolean>(() =>
    store.get<boolean>("mem", false)
  );
  const [notes, setNotes] = useState<string[]>(() => store.get<string[]>("notes", []));
  const [tasks, setTasks] = useState<TaskItem[]>(() => {
    const raw = store.get<Array<TaskItem | { t: string; d: number; dt?: number }>>("tasks", []);
    return raw.map((item, idx) =>
      "text" in item
        ? item
        : {
            id: `legacy-${idx}`,
            text: item.t,
            done: Boolean(item.d),
            doneAt: item.dt,
          }
    );
  });
  const [city, setCity] = useState<string>(() => store.get<string>("city", ""));
  const [emergencyContact, setEmergencyContact] = useState<string>(() =>
    store.get<string>("emg", "")
  );

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const savedMem = store.get<boolean>("mem", false);
    if (savedMem) {
      const savedHist = store.get<Array<{ role: "user" | "assistant"; content: string }>>(
        "hist",
        []
      );
      if (savedHist.length > 0) {
        return [
          INITIAL_MESSAGE,
          ...savedHist.map((h, i) => ({
            id: `restored-${i}`,
            who: h.role === "user" ? ("you" as const) : ("ai" as const),
            text: h.content,
          })),
        ];
      }
    }
    return [INITIAL_MESSAGE];
  });

  const [input, setInput] = useState("");
  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [statusLabel, setStatusLabel] = useState("Online");
  const [asleep, setAsleep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [clockStr, setClockStr] = useState(() =>
    new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
  );
  const [activeView, setActiveView] = useState<ActiveView>(null);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [activeTimers, setActiveTimers] = useState<ActiveTimer[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [suit3D, setSuit3D] = useState<Suit3DState>({
    open: false,
    on: false,
    rot: true,
    view: 0,
    dist: 8,
    color: store.get<ThemeName>("theme", "blue"),
  });
  const [suit3DStatus, setSuit3DStatus] = useState(
    "Ready. Drag to rotate, pinch or scroll to zoom."
  );
  const [suit3DError, setSuit3DError] = useState(false);
  const [suit2D, setSuit2D] = useState<Suit2DConfig>(() =>
    store.get<Suit2DConfig>("suit2d", { color: "blue", emblem: 0 })
  );

  const [visionPrompt, setVisionPrompt] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const logEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceBaseRef = useRef("");
  const voiceTranscriptRef = useRef("");
  const torchStreamRef = useRef<MediaStream | null>(null);
  const sendCommandRef = useRef<(text: string) => void>(() => {});

  const accentHex = THEMES[themeName] || THEMES.blue;

  // Sync CSS theme variable
  useEffect(() => {
    document.documentElement.style.setProperty("--suit-accent", accentHex);
    store.set("theme", themeName);
  }, [accentHex, themeName]);

  // Persist notes, tasks, mode, memory
  useEffect(() => {
    store.set("notes", notes);
  }, [notes]);

  useEffect(() => {
    store.set("tasks", tasks);
  }, [tasks]);

  useEffect(() => {
    store.set("mode", modeIndex);
  }, [modeIndex]);

  useEffect(() => {
    store.set("suit2d", suit2D);
  }, [suit2D]);

  useEffect(() => {
    if (rememberChat) {
      const compactHist = messages
        .filter((m) => m.id !== "welcome")
        .slice(-20)
        .map((m) => ({
          role: m.who === "you" ? ("user" as const) : ("assistant" as const),
          content: m.text,
        }));
      store.set("hist", compactHist);
    }
  }, [messages, rememberChat]);

  // Clock & countdown tick
  useEffect(() => {
    const id = window.setInterval(() => {
      setClockStr(new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Backend health check
  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d: HealthInfo) => setHealth(d))
      .catch(() => setHealth({ ok: false, aiReady: false, webSearch: false, images: false }));
  }, []);

  // Auto scroll chat log
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Escape key closes modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && activeView) {
        setActiveView(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeView]);

  const setStatus = useCallback((state: OrbState, label: string) => {
    setOrbState(state);
    setStatusLabel(label);
  }, []);

  const speak = useCallback(
    (text: string) => {
      speakText(
        text,
        voiceOn,
        () => setStatus("speak", "Speaking"),
        () => setStatus("idle", asleep ? "Standby" : "Online")
      );
    },
    [voiceOn, asleep, setStatus]
  );

  const appendAiReply = useCallback(
    (text: string, links?: ChatLink[]) => {
      setMessages((prev) => [...prev, { id: makeId(), who: "ai", text, links }]);
      speak(text);
    },
    [speak]
  );

  const toggleVoice = useCallback(
    (next?: boolean) => {
      setVoiceOn((prev) => {
        const val = typeof next === "boolean" ? next : !prev;
        if (!val) stopSpeech();
        return val;
      });
    },
    []
  );

  const wakeAssistant = useCallback(() => {
    setAsleep(false);
    setStatus("idle", "Online");
  }, [setStatus]);

  const sleepAssistant = useCallback(() => {
    setAsleep(true);
    stopSpeech();
    setStatus("idle", "Standby");
  }, [setStatus]);

  const handleSuitAction = useCallback(
    (action: SuitAction): string => {
      if (action === "start") {
        wakeAssistant();
        toggleVoice(true);
        const msg = "Assistant started. Say a command or tap the mic.";
        setSuit3DStatus(msg);
        setSuit3DError(false);
        return msg;
      }
      if (action === "stop") {
        sleepAssistant();
        const msg = "Assistant stopped. Tap Start Assistant or say “hey Krish” to wake it.";
        setSuit3DStatus(msg);
        setSuit3DError(false);
        return msg;
      }

      let msg = "";
      setSuit3D((prev) => {
        const next = { ...prev };
        switch (action) {
          case "open":
            msg = prev.open
              ? "The suit is already assembled."
              : "Suit assembling around the avatar…";
            next.open = true;
            break;
          case "close":
            msg = prev.open
              ? "Suit separating into holographic particles…"
              : "The suit is already dispersed.";
            next.open = false;
            break;
          case "on":
            next.on = true;
            msg = "Suit interface ON.";
            break;
          case "off":
            next.on = false;
            msg = "Suit interface OFF.";
            break;
          case "rot":
            next.rot = !prev.rot;
            msg = `Auto-rotate ${next.rot ? "on" : "off"}. Drag the avatar to turn it yourself.`;
            break;
          case "zin":
            next.dist = Math.max(3.5, prev.dist * 0.8);
            msg = "Zooming in.";
            break;
          case "zout":
            next.dist = Math.min(14, prev.dist * 1.25);
            msg = "Zooming out.";
            break;
          case "front":
            next.rot = false;
            next.view = 0;
            msg = "Front view.";
            break;
          case "back":
            next.rot = false;
            next.view = Math.PI;
            msg = "Back view.";
            break;
          case "reset":
            next.open = false;
            next.on = false;
            next.rot = true;
            next.view = 0;
            next.dist = 8;
            next.color = "blue";
            setThemeName("blue");
            msg = "Suit reset to its default state.";
            break;
        }
        return next;
      });
      setSuit3DStatus(msg);
      setSuit3DError(false);
      return msg;
    },
    [wakeAssistant, toggleVoice, sleepAssistant]
  );

  const toggleFlashlight = useCallback(async (turnOn: boolean): Promise<string> => {
    try {
      if (!turnOn) {
        if (torchStreamRef.current) {
          torchStreamRef.current.getTracks().forEach((t) => t.stop());
          torchStreamRef.current = null;
        }
        return "Flashlight off.";
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      const track = stream.getVideoTracks()[0];
      const caps = track.getCapabilities ? (track.getCapabilities() as { torch?: boolean }) : {};
      if (!caps.torch) {
        stream.getTracks().forEach((t) => t.stop());
        return "This device or browser doesn’t allow flashlight control, Krish.";
      }
      await track.applyConstraints({
        advanced: [{ torch: true } as MediaTrackConstraintSet],
      });
      torchStreamRef.current = stream;
      return "Flashlight on. The camera light stays active until you say “flashlight off”.";
    } catch {
      return "I couldn’t reach the flashlight. Allow camera access and try again.";
    }
  }, []);

  const scheduleTimer = useCallback(
    (ms: number, label: string, what?: string) => {
      const id = makeId();
      const endsAt = Date.now() + ms;
      setActiveTimers((prev) => [...prev, { id, label, what, endsAt }]);
      window.setTimeout(() => {
        setActiveTimers((prev) => prev.filter((t) => t.id !== id));
        playTimerBeep();
        try {
          navigator.vibrate?.([200, 100, 200]);
        } catch {
          // Ignore
        }
        appendAiReply(
          what
            ? `Reminder, Krish: ${what}`
            : `Time’s up, Krish! Your ${label} timer is done.`
        );
      }, ms);
    },
    [appendAiReply]
  );

  const runLocalCommand = useCallback(
    async (cmd: string): Promise<{ text: string; links?: ChatLink[] } | null> => {
      const q = cmd.toLowerCase().replace(/[’]/g, "'").trim();
      const raw = cmd.trim();

      if (/^(help|what can you do)/.test(q)) {
        return {
          text: "Try “note buy milk”, “task finish homework”, “tasks”, “done 1”, “remind me in 10 minutes to stretch”, “timer 5 minutes”, “calculate 128*7”, “search latest news”, “mode coder”, “theme gold”, “flip a coin”, “battery”, “mute” or “clear”. Use Scan Photo for Spider Vision, or try “hud”, “suit mode”, “flashlight on”, “open youtube”, “mission mode”, “emergency” or “sleep mode”. Anything else goes to my Gemini AI core.",
        };
      }
      if (/^(clear|reset)( screen| chat)?$/.test(q)) {
        setMessages([]);
        store.set("hist", []);
        return { text: "Screen cleared, Krish." };
      }
      if (/^(mute|be quiet|silence)/.test(q)) {
        toggleVoice(false);
        return { text: "Voice off. I’ll stay text-only." };
      }
      if (/^(unmute|speak up)/.test(q)) {
        toggleVoice(true);
        return { text: "Voice back on, Krish!" };
      }
      if (/\btime\b/.test(q) && !/timer/.test(q) && q.length < 40) {
        return {
          text: `It’s ${new Date().toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          })}, Krish.`,
        };
      }
      if (/\b(date|what day)\b/.test(q) && q.length < 40) {
        return {
          text: `Today is ${new Date().toLocaleDateString(undefined, {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric",
          })}.`,
        };
      }
      if (/\b(battery|suit power)\b/.test(q)) {
        const navBat = navigator as Navigator & {
          getBattery?: () => Promise<{ level: number; charging: boolean }>;
        };
        if (navBat.getBattery) {
          try {
            const b = await navBat.getBattery();
            return {
              text: `Suit power is at ${Math.round(b.level * 100)}%${
                b.charging ? " and charging." : "."
              }`,
            };
          } catch {
            // Fall through
          }
        }
        return {
          text: "This browser won’t let me read the battery, Krish. Check your device status bar instead.",
        };
      }

      const suitCmdMap: Record<string, SuitAction> = {
        "open suit": "open",
        "suit open": "open",
        "close suit": "close",
        "suit close": "close",
        "suit on": "on",
        "activate suit": "on",
        "suit off": "off",
        "deactivate suit": "off",
        "start assistant": "start",
        "stop assistant": "stop",
        "rotate suit": "rot",
        rotate: "rot",
        "3d rotate": "rot",
        "zoom in": "zin",
        "zoom out": "zout",
        "front view": "front",
        "back view": "back",
        "reset suit": "reset",
        "reset interface": "reset",
      };
      if (suitCmdMap[q]) {
        const action = suitCmdMap[q];
        if (action !== "start" && action !== "stop") {
          setActiveView("suit");
        }
        return { text: handleSuitAction(action) };
      }

      if (q === "deactivate hud") {
        setActiveView(null);
        return { text: "HUD closed." };
      }
      if (q === "show system status") {
        setActiveView("dash");
        return { text: "Here’s the system status." };
      }

      let match: RegExpMatchArray | null;

      if ((match = raw.match(/^set city\s+(.+)/i))) {
        const nextCity = match[1].trim().slice(0, 60);
        setCity(nextCity);
        store.set("city", nextCity);
        return {
          text: `City saved: ${nextCity}. Open the HUD to view live weather.`,
        };
      }
      if (/^hey kri/.test(q)) {
        return { text: "I’m here, Krish. What’s the mission?" };
      }
      if (/^(activate |open )?(hud|dashboard|system report|diagnostics)$/.test(q)) {
        setActiveView("dash");
        return { text: "HUD online. Here’s your system report." };
      }
      if (/^(enter |open )?suit( mode| lab| laboratory)?$/.test(q)) {
        setActiveView("suit");
        return { text: "Opening the 3D suit laboratory." };
      }
      if (/^(spider vision|open camera|scan|ocr|read (this )?text)/.test(q)) {
        setVisionPrompt(
          /read|ocr/.test(q)
            ? "Read all visible text in this photo exactly as written, then summarize it in one line."
            : ""
        );
        fileInputRef.current?.click();
        return { text: "Spider Vision ready. Take or choose a photo." };
      }
      if (/^(mission mode|mission control)$/.test(q)) {
        setActiveView("task");
        return { text: "Mission control is open." };
      }
      if (/^(settings|memory settings)$/.test(q)) {
        setActiveView("set");
        return { text: "Settings are open." };
      }
      if (/^(sleep mode|go to sleep|close kri)/.test(q)) {
        sleepAssistant();
        return { text: "Standby mode. Say “hey Krish” to wake me." };
      }
      if ((match = q.match(/^(?:flashlight|torch) (on|off)/))) {
        return { text: await toggleFlashlight(match[1] === "on") };
      }
      if ((match = q.match(/^open (\w+)/)) && APPS[match[1]]) {
        const appName = match[1];
        return {
          text: `Tap the link to open ${appName}.`,
          links: [{ url: APPS[appName], label: `Open ${appName}` }],
        };
      }
      if ((match = raw.match(/^set emergency contact\s+(\+?[\d\s()-]{5,})/i))) {
        const cleanNum = match[1].replace(/[^\d+]/g, "");
        setEmergencyContact(cleanNum);
        store.set("emg", cleanNum);
        return { text: "Emergency contact saved on this device." };
      }
      if (/^emergency/.test(q)) {
        if (!emergencyContact) {
          return {
            text: "No emergency contact yet. Say “set emergency contact” followed by the number.",
          };
        }
        return {
          text: "Emergency shortcut ready. Tap the call link to confirm.",
          links: [{ url: `tel:${emergencyContact}`, label: `Call ${emergencyContact}` }],
        };
      }
      if ((match = raw.match(/^(?:add )?note[: ]+(.+)/i))) {
        const nextNote = match[1].trim();
        const nextNotes = [...notes, nextNote];
        setNotes(nextNotes);
        return { text: `Saved note ${nextNotes.length}: ${nextNote}` };
      }
      if (/^(show |my |list )?notes$/.test(q)) {
        return {
          text: notes.length
            ? notes.map((n, i) => `${i + 1}. ${n}`).join("\n")
            : "No notes yet. Say “note buy milk”.",
        };
      }
      if (/^(clear|delete) notes$/.test(q)) {
        setNotes([]);
        return { text: "Notes cleared." };
      }
      if ((match = raw.match(/^(?:add )?task[: ]+(.+)/i))) {
        const taskText = match[1].trim();
        setTasks((prev) => [...prev, { id: makeId(), text: taskText, done: false }]);
        return { text: `Task added: ${taskText}` };
      }
      if (/^(show |my |list )?tasks$/.test(q)) {
        return {
          text: tasks.length
            ? tasks
                .map((x, i) => `${i + 1}. ${x.done ? "[Done] " : "[ ] "}${x.text}`)
                .join("\n")
            : "No tasks yet. Say “task finish homework”.",
        };
      }
      if ((match = q.match(/^(?:done|finish|complete) (\d+)$/))) {
        const idx = Number(match[1]) - 1;
        const target = tasks[idx];
        if (!target) return { text: "I don’t see that task number, Krish." };
        setTasks((prev) =>
          prev.map((t, i) =>
            i === idx ? { ...t, done: true, doneAt: Date.now() } : t
          )
        );
        return { text: `Nice work! Marked done: ${target.text}` };
      }
      if (/^(clear|delete) (done|finished|completed) tasks$/.test(q)) {
        setTasks((prev) => prev.filter((t) => !t.done));
        return { text: "Cleared the finished tasks." };
      }
      if (/\bcoin\b/.test(q) && q.length < 30) {
        return { text: `It’s ${Math.random() < 0.5 ? "heads" : "tails"}!` };
      }
      if (/^roll (a )?(die|dice|d6)/.test(q)) {
        return { text: `You rolled a ${1 + Math.floor(Math.random() * 6)}!` };
      }
      if ((match = q.match(/^theme (\w+)/))) {
        const key = match[1] as ThemeName;
        if (THEMES[key]) {
          setThemeName(key);
          setSuit3D((prev) => ({ ...prev, color: key }));
          return { text: `Theme switched to ${key}.` };
        }
        return { text: "I have red, blue, green, gold and purple." };
      }
      if ((match = q.match(/^mode (\w+)/))) {
        const idx = MODES.findIndex((m) =>
          m.name.toLowerCase().startsWith(match![1])
        );
        if (idx < 0) {
          return { text: `Modes: ${MODES.map((m) => m.name).join(", ")}.` };
        }
        setModeIndex(idx);
        return { text: `Switched to ${MODES[idx].name} mode.` };
      }
      if ((match = q.match(/^web (on|off)$/))) {
        const nextWeb = match[1] === "on";
        setWebSearch(nextWeb);
        return {
          text: nextWeb
            ? "Live web search is on. I’ll look things up and show sources."
            : "Web search is off.",
        };
      }
      if (q.includes("timer") || /^remind me/.test(q)) {
        const tm = q.match(/(\d+(?:\.\d+)?)\s*([hms])/);
        if (tm) {
          const n = parseFloat(tm[1]);
          const u = tm[2] as "h" | "m" | "s";
          const ms = n * (u === "h" ? 3600 : u === "m" ? 60 : 1) * 1000;
          const unitWord = { h: "hour", m: "minute", s: "second" }[u];
          const lab = `${n} ${unitWord}${n === 1 ? "" : "s"}`;
          const what = (q.match(/\b(?:to|about) (.+)$/) || [])[1];
          scheduleTimer(ms, lab, what);
          return {
            text: `${
              what ? "Reminder set for " : "Timer set for "
            }${lab}. Keep this page open and I’ll alert you when it’s time.`,
          };
        }
        return { text: "How long should the timer run? Try “timer 5 minutes”." };
      }

      const calcResult = evaluateMathExpression(q);
      if (calcResult !== null) {
        return { text: `That comes to ${calcResult}, Krish.` };
      }

      return null;
    },
    [
      toggleVoice,
      handleSuitAction,
      sleepAssistant,
      toggleFlashlight,
      emergencyContact,
      notes,
      tasks,
      scheduleTimer,
    ]
  );

  const askGemini = useCallback(
    async (
      promptText: string,
      forceSearch: boolean,
      imageFile?: File
    ) => {
      const msgId = makeId();
      setMessages((prev) => [...prev, { id: msgId, who: "ai", text: "…" }]);

      const openTasksText =
        tasks
          .filter((t) => !t.done)
          .map((t) => t.text)
          .join("; ") || "none";

      const systemInstruction = `You are Krishh, ${MODES[modeIndex].persona}. The person you help is named Krish (with one h): address them as Krish. Reply in 1 to 3 short sentences unless they ask for more. Plain text only, no markdown. Be accurate and genuinely helpful first; the persona is flavor. Current time: ${new Date().toLocaleString()}. Krish’s open tasks: ${openTasksText}.`;

      const historyPayload = messages
        .filter((m) => m.id !== "welcome")
        .slice(-10)
        .map((m) => ({
          role: m.who === "you" ? ("user" as const) : ("assistant" as const),
          content: m.text,
        }));
      historyPayload.push({ role: "user", content: promptText });

      try {
        let imageBase64: string | undefined;
        let imageMimeType: string | undefined;
        if (imageFile) {
          const encoded = await fileToBase64(imageFile);
          imageBase64 = encoded.data;
          imageMimeType = encoded.mimeType;
        }

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: historyPayload,
            systemInstruction,
            webSearch: webSearch || forceSearch,
            imageBase64,
            imageMimeType,
          }),
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(
            errJson.error || "I couldn’t reach my AI core just now."
          );
        }

        const reader = res.body?.getReader();
        if (!reader) {
          throw new Error("Streaming response unavailable.");
        }

        const decoder = new TextDecoder();
        let buffer = "";
        let finalText = "";
        let finalSources: SourceLink[] = [];

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            const payload = line.slice(6).trim();
            if (!payload) continue;
            const evt = JSON.parse(payload) as {
              type: "delta" | "done" | "error";
              text?: string;
              sources?: SourceLink[];
              message?: string;
            };
            if (evt.type === "delta" && typeof evt.text === "string") {
              finalText = evt.text;
              setMessages((prev) =>
                prev.map((m) => (m.id === msgId ? { ...m, text: evt.text! } : m))
              );
            } else if (evt.type === "done") {
              if (typeof evt.text === "string" && evt.text) {
                finalText = evt.text;
              }
              finalSources = evt.sources || [];
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === msgId
                    ? { ...m, text: finalText || "Done.", sources: finalSources }
                    : m
                )
              );
            } else if (evt.type === "error") {
              throw new Error(evt.message || "AI core error.");
            }
          }
        }

        if (finalText) {
          speak(finalText);
        }
      } catch (err) {
        const errMsg =
          err instanceof Error
            ? err.message
            : "I couldn’t reach my AI core just now. Check your connection and try again.";
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, text: errMsg } : m))
        );
      }
    },
    [tasks, modeIndex, messages, webSearch, speak]
  );

  const sendCommand = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || busy) return;

      setInput("");
      setMessages((prev) => [...prev, { id: makeId(), who: "you", text }]);
      setBusy(true);
      setStatus("think", "Processing");

      const waking =
        asleep && /^(hey|wake|activate|start assistant|good morning)/i.test(text);
      if (waking) wakeAssistant();

      try {
        if (asleep && !waking) {
          appendAiReply("Standby mode. Say “hey Krish” to wake me.");
        } else {
          const localRes = await runLocalCommand(text);
          if (localRes) {
            appendAiReply(localRes.text, localRes.links);
          } else {
            await askGemini(text, /^(search|look up)\b/i.test(text));
          }
        }
      } catch {
        appendAiReply("Something glitched on my end, Krish. Try that command again.");
      } finally {
        setBusy(false);
        setStatus("idle", asleep && !waking ? "Standby" : "Online");
      }
    },
    [busy, asleep, setStatus, wakeAssistant, appendAiReply, runLocalCommand, askGemini]
  );

  useEffect(() => {
    sendCommandRef.current = (t: string) => {
      void sendCommand(t);
    };
  }, [sendCommand]);

  const handleToggleListening = useCallback(() => {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      setListening(false);
      return;
    }

    const rec = createSpeechRecognition();
    if (!rec) {
      appendAiReply(
        "Voice recognition isn’t supported in this browser, Krish. You can type commands instead."
      );
      return;
    }

    stopSpeech();
    voiceBaseRef.current = input.trim() ? `${input.trim()} ` : "";
    voiceTranscriptRef.current = "";
    recognitionRef.current = rec;

    rec.onstart = () => {
      setListening(true);
      setStatus("listen", "Listening");
    };
    rec.onresult = (ev) => {
      let interim = "";
      let finals = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const part = res[0]?.transcript || "";
        if (res.isFinal) finals += `${part} `;
        else interim += part;
      }
      if (finals) {
        voiceBaseRef.current += finals;
      }
      const combined = (voiceBaseRef.current + interim).trim();
      voiceTranscriptRef.current = combined;
      setInput(combined);
    };
    rec.onerror = (ev) => {
      setListening(false);
      setStatus("idle", asleep ? "Standby" : "Online");
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        appendAiReply("Mic access was declined, Krish. You can still type commands.");
      }
    };
    rec.onend = () => {
      setListening(false);
      if (!busy) setStatus("idle", asleep ? "Standby" : "Online");
      const finalCmd = voiceTranscriptRef.current.trim();
      if (finalCmd) {
        voiceTranscriptRef.current = "";
        sendCommandRef.current(finalCmd);
      }
    };

    try {
      rec.start();
    } catch {
      setListening(false);
    }
  }, [listening, input, appendAiReply, setStatus, asleep, busy]);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || busy) return;

    const promptText =
      input.trim() ||
      visionPrompt ||
      "Describe what’s in this photo and anything useful I should know.";
    setInput("");
    setVisionPrompt("");

    const previewUrl = URL.createObjectURL(file);
    setMessages((prev) => [
      ...prev,
      { id: makeId(), who: "you", text: promptText, imageUrl: previewUrl },
    ]);

    setBusy(true);
    setStatus("think", "Scanning");
    try {
      await askGemini(promptText, false, file);
    } finally {
      setBusy(false);
      setStatus("idle", asleep ? "Standby" : "Online");
    }
  };

  const viewTitle = useMemo(() => {
    switch (activeView) {
      case "dash":
        return "Krishh HUD";
      case "vis":
        return "Spider Vision";
      case "apps":
        return "Apps";
      case "suit":
        return "Suit Lab 3D";
      case "suit2d":
        return "Suit Lab 2D";
      case "task":
        return "Mission Control";
      case "set":
        return "Settings";
      default:
        return "";
    }
  }, [activeView]);

  return (
    <div className="h-full flex flex-col overflow-hidden text-[#e8f6ff]">
      {/* Top Bar: 3 clean zones */}
      <header className="flex items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6 py-2.5 border-b border-[#19f2e6]/25 bg-black/70 shrink-0">
        <span
          className="font-display text-lg sm:text-xl font-bold tracking-[0.14em] whitespace-nowrap shrink-0"
          style={{ textShadow: "0 0 12px rgba(25,242,230,0.65)" }}
        >
          Krishh
        </span>

        <div className="flex items-center gap-3 text-xs sm:text-sm text-[#7f94ab] whitespace-nowrap shrink-0 tabular-nums">
          <span style={{ color: accentHex }}>{statusLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{clockStr}</span>
        </div>

        <button
          type="button"
          onClick={() => toggleVoice()}
          aria-pressed={voiceOn}
          className="min-h-[40px] px-3.5 py-1.5 rounded-full border border-[#19f2e6]/30 text-xs sm:text-sm text-[#19f2e6] hover:border-[#19f2e6] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          {voiceOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          <span>{voiceOn ? "Voice on" : "Voice off"}</span>
        </button>
      </header>

      {/* Main Responsive Workspace */}
      <div className="flex-1 min-h-0 max-w-7xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-6 px-3 sm:px-6 py-2.5 sm:py-4 overflow-hidden">
        {/* Left Column (Reactor Core & Suit Controls) */}
        <aside className="lg:col-span-5 xl:col-span-4 flex flex-col justify-between gap-3 shrink-0 lg:overflow-y-auto">
          <div className="flex gap-2.5 justify-center">
            <button
              type="button"
              onClick={() => void sendCommand("help")}
              className="flex-1 min-h-[44px] px-3 py-2 rounded-lg border border-[#19f2e6]/35 bg-[#004650]/40 font-display text-xs font-bold tracking-wider text-[#19f2e6] hover:border-[#19f2e6] transition-colors whitespace-nowrap"
              style={{ boxShadow: "0 0 12px rgba(25,242,230,0.18)" }}
            >
              All Commands
            </button>
            <button
              type="button"
              onClick={handleToggleListening}
              className={`flex-1 min-h-[44px] px-3 py-2 rounded-lg border font-display text-xs font-bold tracking-wider transition-colors whitespace-nowrap ${
                listening
                  ? "border-[#19f2e6] bg-[#19f2e6] text-[#04101c]"
                  : "border-[#19f2e6]/35 bg-[#004650]/40 text-[#19f2e6] hover:border-[#19f2e6]"
              }`}
              style={{ boxShadow: "0 0 12px rgba(25,242,230,0.18)" }}
            >
              {listening ? "Stop Listening" : "Start Listening"}
            </button>
          </div>

          <div className="py-1 flex flex-col items-center">
            <ReactorOrb
              state={orbState}
              asleep={asleep}
              accentHex={accentHex}
              compact={false}
            />
          </div>

          {/* Active Timers Banner */}
          {activeTimers.length > 0 && (
            <div className="rounded-xl border border-[#19f2e6]/30 bg-[#002832]/40 px-3.5 py-2.5 space-y-1">
              {activeTimers.map((timer) => {
                const secsLeft = Math.max(0, Math.ceil((timer.endsAt - nowMs) / 1000));
                const mins = Math.floor(secsLeft / 60);
                const secs = secsLeft % 60;
                return (
                  <div
                    key={timer.id}
                    className="flex items-center justify-between text-xs tabular-nums"
                  >
                    <span className="text-[#bfefff] truncate">
                      {timer.what ? `Reminder: ${timer.what}` : `${timer.label} timer`}
                    </span>
                    <span className="font-display text-[#19f2e6] shrink-0 ml-2">
                      {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Mode / Web / Vision / Suit Lab Quick Controls */}
          <div className="hidden lg:grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                const next = (modeIndex + 1) % MODES.length;
                setModeIndex(next);
                appendAiReply(`Switched to ${MODES[next].name} mode.`);
              }}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-[#19f2e6]/25 bg-[#00323c]/35 text-xs text-[#e8f6ff] hover:border-[#19f2e6]/60 flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#19f2e6]" />
              <span>Mode: {MODES[modeIndex].name}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !webSearch;
                setWebSearch(next);
                appendAiReply(
                  next
                    ? "Live web search is on. I’ll look things up and show sources."
                    : "Web search is off."
                );
              }}
              aria-pressed={webSearch}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                webSearch
                  ? "border-[#19f2e6] bg-[#19f2e6]/15 text-[#19f2e6]"
                  : "border-[#19f2e6]/25 bg-[#00323c]/35 text-[#e8f6ff] hover:border-[#19f2e6]/60"
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{webSearch ? "Web Search On" : "Web Search Off"}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView("suit")}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-[#19f2e6]/25 bg-[#00323c]/35 text-xs text-[#e8f6ff] hover:border-[#19f2e6]/60 whitespace-nowrap"
            >
              3D Suit Lab
            </button>

            <button
              type="button"
              onClick={() => setActiveView("set")}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-[#19f2e6]/25 bg-[#00323c]/35 text-xs text-[#e8f6ff] hover:border-[#19f2e6]/60 flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#19f2e6]" />
              <span>Settings</span>
            </button>
          </div>

          {/* Desktop Quick Command Chips */}
          <div className="hidden lg:flex flex-wrap gap-1.5">
            {QUICK_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => void sendCommand(cmd)}
                className="min-h-[36px] px-3 py-1 rounded-full border border-[#19f2e6]/25 bg-black/40 text-xs text-[#19f2e6] hover:border-[#19f2e6] transition-colors"
              >
                {cmd}
              </button>
            ))}
          </div>
        </aside>

        {/* Right Column (Message Log, Dock, Command Bar) */}
        <section className="lg:col-span-7 xl:col-span-8 flex flex-col min-h-0 gap-2.5">
          {/* Chat Log */}
          <main
            aria-live="polite"
            className="flex-1 min-h-0 overflow-y-auto rounded-2xl border border-[#19f2e6]/25 bg-[#002d37]/25 p-3 sm:p-4 space-y-3"
            style={{ boxShadow: "inset 0 0 18px rgba(25,242,230,0.06)" }}
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`max-w-[88%] px-3.5 py-2.5 border text-sm sm:text-base leading-relaxed ${
                  msg.who === "you"
                    ? "ml-auto rounded-2xl rounded-tr-sm border-[#d9a21b]/55 bg-transparent"
                    : "mr-auto rounded-2xl rounded-tl-sm border-[#19f2e6]/25 bg-[#004650]/25"
                }`}
              >
                <span className="block text-[11px] text-[#7f94ab] mb-0.5">
                  {msg.who === "you" ? "You" : "Krishh"}
                </span>
                {msg.imageUrl && (
                  <img
                    src={msg.imageUrl}
                    alt="Uploaded for Spider Vision analysis"
                    referrerPolicy="no-referrer"
                    className="block max-w-full max-h-48 rounded-lg my-1.5"
                  />
                )}
                <p className="m-0 whitespace-pre-wrap break-words">{msg.text}</p>
                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-2 pt-1.5 border-t border-[#19f2e6]/15 space-y-1">
                    {msg.sources.map((src, idx) => (
                      <a
                        key={idx}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block text-xs text-[#19f2e6] hover:underline break-all"
                      >
                        {src.title || src.url}
                      </a>
                    ))}
                  </div>
                )}
                {msg.links && msg.links.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {msg.links.map((lnk, idx) => (
                      <a
                        key={idx}
                        href={lnk.url}
                        target={lnk.url.startsWith("tel:") ? undefined : "_blank"}
                        rel="noopener noreferrer"
                        className="inline-flex items-center px-3 py-1.5 rounded-lg border border-[#19f2e6]/40 bg-[#004650]/45 text-xs text-[#19f2e6] hover:border-[#19f2e6]"
                      >
                        {lnk.label}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <div ref={logEndRef} />
          </main>

          {/* Compact Utility Pill Dock */}
          <div className="flex items-center justify-between gap-2 shrink-0">
            <nav
              aria-label="Quick actions"
              className="mx-auto flex items-center gap-2.5 px-3 py-1.5 rounded-full border border-[#19f2e6]/30 bg-[#00323c]/35"
            >
              <button
                type="button"
                aria-label="Mission control"
                onClick={() => setActiveView("task")}
                className="w-11 h-11 rounded-full border border-[#19f2e6]/25 bg-[#005a64]/35 text-[#19f2e6] flex items-center justify-center hover:border-[#19f2e6]"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="What time is it"
                onClick={() => void sendCommand("what time is it")}
                className="w-11 h-11 rounded-full border border-[#19f2e6]/25 bg-[#005a64]/35 text-[#4aa8ff] flex items-center justify-center hover:border-[#19f2e6]"
              >
                <Clock className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Battery"
                onClick={() => void sendCommand("battery")}
                className="w-11 h-11 rounded-full border border-[#19f2e6]/25 bg-[#005a64]/35 text-[#4aa8ff] flex items-center justify-center hover:border-[#19f2e6]"
              >
                <BatteryCharging className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="System HUD and weather"
                onClick={() => setActiveView("dash")}
                className="w-11 h-11 rounded-full border border-[#19f2e6]/25 bg-[#005a64]/35 text-[#4aa8ff] flex items-center justify-center hover:border-[#19f2e6]"
              >
                <CloudSun className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Standby or wake"
                onClick={() => {
                  if (asleep) {
                    wakeAssistant();
                    appendAiReply("Back online, Krish.");
                  } else {
                    void sendCommand("sleep mode");
                  }
                }}
                className="w-11 h-11 rounded-full border border-[#19f2e6]/25 bg-[#005a64]/35 text-[#4aa8ff] flex items-center justify-center hover:border-[#19f2e6]"
              >
                <Power className="w-4 h-4" />
              </button>
            </nav>
          </div>

          {/* Command Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendCommand(input);
            }}
            className="flex items-center gap-2 shrink-0 pb-1"
          >
            <button
              type="button"
              onClick={handleToggleListening}
              aria-label="Speak a command"
              aria-pressed={listening}
              className={`w-12 h-12 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                listening
                  ? "border-[#19f2e6] bg-[#19f2e6] text-[#041018]"
                  : "border-[#19f2e6]/30 bg-[#081228]/85 text-[#19f2e6] hover:border-[#19f2e6]"
              }`}
            >
              {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={() => setActiveView("vis")}
              aria-label="Spider Vision photo scan"
              className="w-12 h-12 rounded-full border border-[#19f2e6]/30 bg-[#081228]/85 text-[#19f2e6] hover:border-[#19f2e6] flex items-center justify-center shrink-0"
            >
              <Camera className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setWebSearch((w) => !w)}
              aria-label="Toggle live web search"
              aria-pressed={webSearch}
              className={`lg:hidden w-12 h-12 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                webSearch
                  ? "border-[#19f2e6] bg-[#19f2e6]/20 text-[#19f2e6]"
                  : "border-[#19f2e6]/30 bg-[#081228]/85 text-[#7f94ab]"
              }`}
            >
              <Globe className="w-5 h-5" />
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Give me a command…"
              enterKeyHint="send"
              autoComplete="off"
              aria-label="Command"
              className="flex-1 min-w-0 h-12 px-4 rounded-xl border border-[#19f2e6]/30 bg-[#002832]/55 text-base text-[#e8f6ff] placeholder-[#7f94ab] focus:outline-none focus:border-[#19f2e6]"
            />

            <button
              type="submit"
              disabled={busy}
              aria-label="Send"
              className="w-12 h-12 rounded-full flex items-center justify-center shrink-0 text-[#04101c] font-bold transition-transform active:scale-95 disabled:opacity-60"
              style={{ backgroundColor: accentHex }}
            >
              <Send className="w-5 h-5" />
            </button>
          </form>
        </section>
      </div>

      {/* Hidden Photo Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoChange}
        className="hidden"
      />

      {/* Full Overlay Workspace Modal */}
      {activeView && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={viewTitle}
          className="fixed inset-0 z-50 bg-black/95 flex flex-col"
        >
          <div className="max-w-4xl w-full mx-auto flex flex-col h-full">
            <div className="flex items-center justify-between px-4 sm:px-6 py-3 border-b border-[#19f2e6]/25 shrink-0">
              <h2 className="font-display text-base sm:text-lg font-bold tracking-wider text-[#19f2e6]">
                {viewTitle}
              </h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setActiveView(null)}
                className="w-10 h-10 rounded-full border border-[#19f2e6]/35 text-[#19f2e6] flex items-center justify-center hover:border-[#19f2e6]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
              {activeView === "dash" && (
                <HudDashboard
                  orbState={orbState}
                  health={health}
                  city={city}
                  onSaveCity={(nextCity) => {
                    setCity(nextCity);
                    store.set("city", nextCity);
                  }}
                  onNavigate={(v) => setActiveView(v)}
                  onTriggerVoice={() => {
                    setActiveView(null);
                    handleToggleListening();
                  }}
                />
              )}

              {activeView === "suit" && (
                <SuitLab3D
                  suitState={suit3D}
                  asleep={asleep}
                  statusMessage={suit3DStatus}
                  isError={suit3DError}
                  onAction={(action) => {
                    handleSuitAction(action);
                  }}
                  onColorChange={(c) => {
                    setThemeName(c);
                    setSuit3D((prev) => ({ ...prev, color: c }));
                    setSuit3DStatus(`Armor color: ${c}.`);
                    setSuit3DError(false);
                  }}
                  onViewChange={(view, rot) => {
                    setSuit3D((prev) => ({ ...prev, view, rot }));
                  }}
                  onZoomChange={(dist) => {
                    setSuit3D((prev) => ({ ...prev, dist }));
                  }}
                  onOpen2D={() => setActiveView("suit2d")}
                />
              )}

              {activeView === "suit2d" && (
                <SuitLab2D
                  config={suit2D}
                  onUpdateConfig={(next) => {
                    setSuit2D(next);
                    setThemeName(next.color);
                  }}
                  onActivateScan={() => appendAiReply("Suit online. Scan complete, Krish.")}
                  onOpen3D={() => setActiveView("suit")}
                />
              )}

              {activeView === "task" && (
                <MissionControlModal
                  tasks={tasks}
                  notes={notes}
                  accentHex={accentHex}
                  onToggleTask={(id) =>
                    setTasks((prev) =>
                      prev.map((t) =>
                        t.id === id
                          ? { ...t, done: !t.done, doneAt: !t.done ? Date.now() : undefined }
                          : t
                      )
                    )
                  }
                  onAddTask={(text) =>
                    setTasks((prev) => [...prev, { id: makeId(), text, done: false }])
                  }
                  onClearDoneTasks={() =>
                    setTasks((prev) => prev.filter((t) => !t.done))
                  }
                  onStartFocusTimer={() => {
                    setActiveView(null);
                    scheduleTimer(25 * 60 * 1000, "25 minutes", "take a break");
                    appendAiReply(
                      "Reminder set for 25 minutes. Keep this page open and I’ll alert you when it’s time."
                    );
                  }}
                />
              )}

              {activeView === "vis" && (
                <SpiderVisionModal
                  onSelectMode={(prompt) => {
                    setVisionPrompt(prompt);
                    setActiveView(null);
                    fileInputRef.current?.click();
                  }}
                />
              )}

              {activeView === "apps" && <AppsModal />}

              {activeView === "set" && (
                <SettingsModal
                  rememberChat={rememberChat}
                  voiceOn={voiceOn}
                  emergencyContact={emergencyContact}
                  onToggleMemory={(next) => {
                    setRememberChat(next);
                    store.set("mem", next);
                    if (!next) store.set("hist", []);
                  }}
                  onToggleVoice={(next) => toggleVoice(next)}
                  onSaveEmergencyContact={(num) => {
                    setEmergencyContact(num);
                    store.set("emg", num);
                    appendAiReply("Emergency contact saved on this device.");
                  }}
                  onForgetHistory={() => {
                    setMessages([INITIAL_MESSAGE]);
                    store.set("hist", []);
                  }}
                  onDeleteAllData={() => {
                    setNotes([]);
                    setTasks([]);
                    setMessages([INITIAL_MESSAGE]);
                    setEmergencyContact("");
                    setCity("");
                    ["notes", "tasks", "hist"].forEach((k) => store.set(k, []));
                    store.set("emg", "");
                    store.set("city", "");
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
