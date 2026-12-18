import React from "react";
import type { OrbState } from "../types";

interface ReactorOrbProps {
  state: OrbState;
  asleep: boolean;
  accentHex: string;
  compact?: boolean;
}

export const ReactorOrb: React.FC<ReactorOrbProps> = ({
  state,
  asleep,
  accentHex,
  compact = false,
}) => {
  const ringColor =
    state === "listen"
      ? "#7fe7ff"
      : state === "think"
        ? "#ffc14d"
        : state === "speak"
          ? "#ffffff"
          : accentHex;

  const isFast = state === "think";
  const isGlowing = state === "listen" || state === "speak";
  const sizeClass = compact ? "w-36 h-36" : "w-44 h-44 sm:w-48 sm:h-48";

  return (
    <div
      className={`relative mx-auto flex-none select-none transition-opacity duration-300 ${sizeClass} ${
        asleep ? "opacity-30" : "opacity-100"
      }`}
      aria-hidden="true"
    >
      {/* Outer housing */}
      <div
        className={`absolute inset-0 rounded-full ${isGlowing ? "reactor-core-pulse" : ""}`}
        style={{
          background:
            "radial-gradient(circle, #000 0 60%, rgba(0,70,160,0.9) 61% 74%, rgba(0,110,255,0.35) 75%, transparent 80%)",
          boxShadow: `0 0 40px ${isGlowing ? ringColor : "rgba(0,120,255,0.45)"}`,
        }}
      />
      {/* Rotating arc 1 */}
      <div
        className={`absolute inset-[12%] rounded-full border-4 border-transparent ${
          isFast ? "reactor-ring-outer-fast" : "reactor-ring-outer"
        }`}
        style={{
          borderTopColor: ringColor,
          borderLeftColor: ringColor,
        }}
      />
      {/* Inner metallic collar */}
      <div className="absolute inset-[22%] rounded-full border-[3px] border-[#c9d3d6]/80" />
      {/* Counter-rotating arc 2 */}
      <div
        className={`absolute inset-[26%] rounded-full border-[3px] border-transparent ${
          isFast ? "reactor-ring-inner-fast" : "reactor-ring-inner"
        }`}
        style={{
          borderTopColor: ringColor,
          borderRightColor: ringColor,
        }}
      />
      {/* Core collar */}
      <div className="absolute inset-[30%] rounded-full border-[3px] border-[#c9d3d6]/80" />
      {/* Core label */}
      <div className="absolute inset-0 flex items-center justify-center font-display text-[10px] font-bold tracking-[0.22em] text-[#d9a21b] pl-[0.22em]">
        KRISHH
      </div>
    </div>
  );
};
