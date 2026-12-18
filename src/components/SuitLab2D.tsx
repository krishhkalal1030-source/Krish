import React, { useState } from "react";
import { THEMES } from "../lib/constants";
import type { Suit2DConfig, ThemeName } from "../types";

interface SuitLab2DProps {
  config: Suit2DConfig;
  onUpdateConfig: (next: Suit2DConfig) => void;
  onActivateScan: () => void;
  onOpen3D: () => void;
}

const EMBLEM_NAMES = ["Spider", "Bolt", "Star"];

export const SuitLab2D: React.FC<SuitLab2DProps> = ({
  config,
  onUpdateConfig,
  onActivateScan,
  onOpen3D,
}) => {
  const [scanning, setScanning] = useState(false);
  const accent = THEMES[config.color] || THEMES.blue;

  const triggerScan = () => {
    setScanning(false);
    requestAnimationFrame(() => {
      setScanning(true);
      onActivateScan();
      window.setTimeout(() => setScanning(false), 1700);
    });
  };

  return (
    <div className="space-y-4">
      <div className="max-w-[240px] mx-auto relative">
        <svg viewBox="0 0 200 244" role="img" aria-label="Krish cyber suit preview" className="w-full block">
          <path
            d="M100 8c-38 0-62 30-62 70 0 38 22 66 62 66s62-28 62-66C162 38 138 8 100 8z"
            fill="#08121f"
            stroke={accent}
            strokeWidth="2"
          />
          <path
            d="M100 18v52M66 32l34 20 34-20M52 110l48-26 48 26"
            stroke={accent}
            opacity="0.3"
            fill="none"
          />
          <path
            d="M50 82c10-16 36-14 44 6-8 18-34 20-44-6zM150 82c-10-16-36-14-44 6 8 18 34 20 44-6z"
            fill={accent}
            style={{
              filter: scanning ? `drop-shadow(0 0 10px ${accent})` : "none",
            }}
          />
          <path
            d="M44 156h112l16 78H28z"
            fill="#08121f"
            stroke={accent}
            strokeWidth="2"
          />
          <g transform="translate(100 198)" stroke={accent} fill={accent} strokeWidth="2.5">
            {config.emblem === 0 && (
              <>
                <circle r="7" />
                <path
                  fill="none"
                  d="M-7-3L-24-14M-8 0L-26 0M-7 3L-24 14M7-3L24-14M8 0L26 0M7 3L24 14M0-7V-18"
                />
              </>
            )}
            {config.emblem === 1 && <path d="M4-22L-12 4h10L-4 22 14-6H4z" />}
            {config.emblem === 2 && (
              <path d="M0-20L6-6L21-6L9 3L13 18L0 9L-13 18L-9 3L-21-6L-6-6Z" />
            )}
          </g>
          {scanning && (
            <rect
              className="suit-scan-line"
              x="0"
              y="0"
              width="200"
              height="5"
              fill={accent}
            />
          )}
        </svg>
      </div>

      <div>
        <p className="text-xs text-[#7f94ab] mb-2">Armor Color</p>
        <div className="grid grid-cols-5 gap-2">
          {(Object.keys(THEMES) as ThemeName[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onUpdateConfig({ ...config, color: c })}
              className={`min-h-[44px] rounded-xl border text-xs capitalize transition-colors ${
                config.color === c
                  ? "border-[#19f2e6] bg-[#19f2e6]/15 text-[#19f2e6]"
                  : "border-[#19f2e6]/25 bg-[#004650]/30 text-[#e8f6ff]"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="text-xs text-[#7f94ab] mb-2">Chest Emblem</p>
        <div className="grid grid-cols-3 gap-2">
          {EMBLEM_NAMES.map((name, idx) => (
            <button
              key={name}
              type="button"
              onClick={() => onUpdateConfig({ ...config, emblem: idx })}
              className={`min-h-[44px] rounded-xl border text-xs transition-colors ${
                config.emblem === idx
                  ? "border-[#19f2e6] bg-[#19f2e6]/15 text-[#19f2e6]"
                  : "border-[#19f2e6]/25 bg-[#004650]/30 text-[#e8f6ff]"
              }`}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={triggerScan}
          className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl font-display text-xs tracking-wider text-[#04101c] font-bold transition-transform active:scale-[0.98]"
          style={{ backgroundColor: accent }}
        >
          Activate Suit Scan
        </button>
        <button
          type="button"
          onClick={onOpen3D}
          className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#19f2e6]/35 bg-[#004650]/35 text-xs font-display text-[#19f2e6]"
        >
          Open 3D Suit Lab
        </button>
      </div>

      <p className="text-xs text-[#7f94ab]">
        Krish Cyber Suit, Mark 01: a digital avatar and interface theme, not protective equipment.
      </p>
    </div>
  );
};
