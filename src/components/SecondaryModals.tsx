import React, { useState } from "react";
import { APPS } from "../lib/constants";

interface SpiderVisionModalProps {
  onSelectMode: (prompt: string) => void;
}

export const SpiderVisionModal: React.FC<SpiderVisionModalProps> = ({
  onSelectMode,
}) => {
  return (
    <div className="space-y-3">
      <p className="text-sm text-[#7f94ab]">
        Choose an analysis mode, then capture or upload a photo.
      </p>
      <button
        type="button"
        onClick={() =>
          onSelectMode(
            "Identify the main objects in this photo and explain what they are."
          )
        }
        className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[#19f2e6]/30 bg-[#004650]/35 text-left text-sm text-[#e8f6ff] hover:border-[#19f2e6]"
      >
        Identify Objects
      </button>
      <button
        type="button"
        onClick={() =>
          onSelectMode(
            "Read all visible text in this photo exactly as written, then summarize it in one line."
          )
        }
        className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[#19f2e6]/30 bg-[#004650]/35 text-left text-sm text-[#e8f6ff] hover:border-[#19f2e6]"
      >
        Read Text (OCR)
      </button>
      <button
        type="button"
        onClick={() => onSelectMode("")}
        className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[#19f2e6]/30 bg-[#004650]/35 text-left text-sm text-[#e8f6ff] hover:border-[#19f2e6]"
      >
        Ask My Own Question
      </button>
    </div>
  );
};

export const AppsModal: React.FC = () => {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {Object.entries(APPS).map(([name, url]) => (
        <a
          key={name}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[48px] px-4 py-3 rounded-xl border border-[#19f2e6]/30 bg-[#004650]/35 text-center text-sm capitalize text-[#e8f6ff] hover:border-[#19f2e6] flex items-center justify-center"
        >
          {name}
        </a>
      ))}
    </div>
  );
};

interface SettingsModalProps {
  rememberChat: boolean;
  voiceOn: boolean;
  emergencyContact: string;
  onToggleMemory: (next: boolean) => void;
  onToggleVoice: (next: boolean) => void;
  onSaveEmergencyContact: (num: string) => void;
  onForgetHistory: () => void;
  onDeleteAllData: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  rememberChat,
  voiceOn,
  emergencyContact,
  onToggleMemory,
  onToggleVoice,
  onSaveEmergencyContact,
  onForgetHistory,
  onDeleteAllData,
}) => {
  const [emgDraft, setEmgDraft] = useState(emergencyContact);
  const [erasedMsg, setErasedMsg] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [deletedAll, setDeletedAll] = useState(false);

  return (
    <div className="space-y-4">
      <div className="divide-y divide-[#19f2e6]/15">
        <label className="flex items-center gap-3 py-3 cursor-pointer min-h-[48px]">
          <input
            type="checkbox"
            checked={rememberChat}
            onChange={(e) => onToggleMemory(e.target.checked)}
            className="w-5 h-5 accent-[#19f2e6]"
          />
          <span className="text-sm text-[#e8f6ff]">Remember chats on this device</span>
        </label>

        <label className="flex items-center gap-3 py-3 cursor-pointer min-h-[48px]">
          <input
            type="checkbox"
            checked={voiceOn}
            onChange={(e) => onToggleVoice(e.target.checked)}
            className="w-5 h-5 accent-[#19f2e6]"
          />
          <span className="text-sm text-[#e8f6ff]">Spoken replies</span>
        </label>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSaveEmergencyContact(emgDraft.replace(/[^\d+]/g, ""));
        }}
        className="space-y-2 pt-2 border-t border-[#19f2e6]/20"
      >
        <label className="block text-xs text-[#7f94ab]">Emergency Contact Number</label>
        <div className="flex gap-2">
          <input
            type="tel"
            value={emgDraft}
            onChange={(e) => setEmgDraft(e.target.value)}
            placeholder="+1 555 010 9999"
            className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#19f2e6]/30 bg-black/50 text-sm text-[#e8f6ff] focus:outline-none focus:border-[#19f2e6]"
          />
          <button
            type="submit"
            className="min-h-[44px] px-4 py-2 rounded-xl border border-[#19f2e6]/35 bg-[#004650]/40 text-xs text-[#19f2e6]"
          >
            Save
          </button>
        </div>
      </form>

      <div className="space-y-2 pt-2">
        <button
          type="button"
          onClick={() => {
            onForgetHistory();
            setErasedMsg(true);
          }}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#19f2e6]/30 bg-[#004650]/35 text-sm text-[#e8f6ff]"
        >
          {erasedMsg ? "Chat memory erased" : "Forget chat memory"}
        </button>

        <button
          type="button"
          onClick={() => {
            if (!confirmDeleteAll) {
              setConfirmDeleteAll(true);
              return;
            }
            onDeleteAllData();
            setDeletedAll(true);
            setConfirmDeleteAll(false);
          }}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-rose-500/40 bg-rose-950/30 text-sm text-rose-200"
        >
          {deletedAll
            ? "All saved data deleted"
            : confirmDeleteAll
              ? "Tap again to confirm deletion"
              : "Delete notes, tasks and all saved data"}
        </button>
      </div>
    </div>
  );
};
