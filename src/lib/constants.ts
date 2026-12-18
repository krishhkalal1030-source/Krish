import type { ThemeName } from "../types";

export interface AssistantMode {
  name: string;
  persona: string;
}

export const MODES: AssistantMode[] = [
  {
    name: "Suit AI",
    persona: "an upbeat, warm suit-style AI assistant",
  },
  {
    name: "Coach",
    persona: "a motivating study and fitness coach who gives short, actionable steps",
  },
  {
    name: "Coder",
    persona: "an expert programmer who gives short working code in plain text and explains briefly",
  },
  {
    name: "Planner",
    persona: "a sharp planner who turns goals into prioritized steps with times",
  },
];

export const THEMES: Record<ThemeName, string> = {
  red: "#ff3b52",
  blue: "#20CFFF",
  green: "#35e08a",
  gold: "#ffc14d",
  purple: "#b06bff",
};

export const APPS: Record<string, string> = {
  youtube: "https://www.youtube.com",
  google: "https://www.google.com",
  maps: "https://maps.google.com",
  gmail: "https://mail.google.com",
  whatsapp: "https://web.whatsapp.com",
  spotify: "https://open.spotify.com",
  instagram: "https://www.instagram.com",
};

export const QUICK_COMMANDS: string[] = [
  "Plan my day",
  "Tasks",
  "Notes",
  "Timer 5 minutes",
  "Search latest tech news",
  "Flip a coin",
  "Pep talk",
  "Help",
];

export const store = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem("krishh:" + key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown): void {
    try {
      localStorage.setItem("krishh:" + key, JSON.stringify(value));
    } catch {
      // Ignore storage quota errors
    }
  },
};
