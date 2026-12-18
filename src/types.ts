export type OrbState = "idle" | "listen" | "think" | "speak";

export type ThemeName = "red" | "blue" | "green" | "gold" | "purple";

export type ActiveView =
  | null
  | "dash"
  | "vis"
  | "apps"
  | "suit"
  | "suit2d"
  | "task"
  | "set";

export interface SourceLink {
  url: string;
  title?: string;
}

export interface ChatLink {
  url: string;
  label: string;
}

export interface ChatMessage {
  id: string;
  who: "you" | "ai";
  text: string;
  imageUrl?: string;
  sources?: SourceLink[];
  links?: ChatLink[];
}

export interface TaskItem {
  id: string;
  text: string;
  done: boolean;
  doneAt?: number;
}

export interface ActiveTimer {
  id: string;
  label: string;
  what?: string;
  endsAt: number;
}

export type SuitAction =
  | "open"
  | "close"
  | "on"
  | "off"
  | "start"
  | "stop"
  | "rot"
  | "zin"
  | "zout"
  | "front"
  | "back"
  | "reset";

export interface Suit3DState {
  open: boolean;
  on: boolean;
  rot: boolean;
  view: number;
  dist: number;
  color: ThemeName;
}

export interface Suit2DConfig {
  color: ThemeName;
  emblem: number;
}

export interface HealthInfo {
  ok: boolean;
  aiReady: boolean;
  webSearch: boolean;
  images: boolean;
}
