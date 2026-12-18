import React, { useState } from "react";
import type { TaskItem } from "../types";

interface MissionControlModalProps {
  tasks: TaskItem[];
  notes: string[];
  accentHex: string;
  onToggleTask: (id: string) => void;
  onAddTask: (text: string) => void;
  onClearDoneTasks: () => void;
  onStartFocusTimer: () => void;
}

export const MissionControlModal: React.FC<MissionControlModalProps> = ({
  tasks,
  notes,
  accentHex,
  onToggleTask,
  onAddTask,
  onClearDoneTasks,
  onStartFocusTimer,
}) => {
  const [newTask, setNewTask] = useState("");
  const doneCount = tasks.filter((t) => t.done).length;
  const pct = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTask.trim();
    if (!clean) return;
    onAddTask(clean);
    setNewTask("");
  };

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center justify-between text-xs text-[#7f94ab] mb-2 tabular-nums">
          <span>
            {doneCount} of {tasks.length} missions complete
          </span>
          <span>{pct}%</span>
        </div>
        <div className="h-2 rounded-full bg-[#19f2e6]/15 overflow-hidden">
          <div
            className="h-full bg-[#19f2e6] transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      <form onSubmit={handleAdd} className="flex gap-2">
        <input
          type="text"
          value={newTask}
          onChange={(e) => setNewTask(e.target.value)}
          placeholder="Add a mission task…"
          className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-[#19f2e6]/30 bg-black/50 text-sm text-[#e8f6ff] focus:outline-none focus:border-[#19f2e6]"
        />
        <button
          type="submit"
          className="min-h-[44px] px-4 py-2 rounded-xl border border-[#19f2e6]/40 bg-[#004650]/45 text-xs font-display text-[#19f2e6] hover:border-[#19f2e6]"
        >
          Add Task
        </button>
      </form>

      <div className="divide-y divide-[#19f2e6]/15">
        {tasks.length === 0 ? (
          <p className="text-sm text-[#7f94ab] py-3">
            No missions yet. Add one above or say “task finish homework”.
          </p>
        ) : (
          tasks.map((task) => (
            <label
              key={task.id}
              className="flex items-center gap-3 py-3 cursor-pointer min-h-[48px]"
            >
              <input
                type="checkbox"
                checked={task.done}
                onChange={() => onToggleTask(task.id)}
                className="w-5 h-5 accent-[#19f2e6] rounded"
              />
              <span
                className={`text-sm flex-1 ${
                  task.done ? "line-through text-[#7f94ab]" : "text-[#e8f6ff]"
                }`}
              >
                {task.text}
                {task.doneAt && (
                  <span className="ml-2 text-xs text-[#7f94ab]">
                    · done {new Date(task.doneAt).toLocaleDateString()}
                  </span>
                )}
              </span>
            </label>
          ))
        )}
      </div>

      {notes.length > 0 && (
        <div className="pt-2 border-t border-[#19f2e6]/20">
          <p className="text-xs text-[#7f94ab] mb-2">Saved Notes ({notes.length})</p>
          <ul className="space-y-1.5 text-sm text-[#e8f6ff]">
            {notes.map((n, i) => (
              <li key={i} className="text-xs text-[#bfefff]">
                {i + 1}. {n}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-3 pt-2">
        <button
          type="button"
          onClick={onStartFocusTimer}
          className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl font-display text-xs tracking-wider text-[#04101c] font-bold"
          style={{ backgroundColor: accentHex }}
        >
          Start 25-Minute Focus Session
        </button>
        {doneCount > 0 && (
          <button
            type="button"
            onClick={onClearDoneTasks}
            className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#19f2e6]/30 bg-[#004650]/35 text-xs text-[#e8f6ff]"
          >
            Clear Finished
          </button>
        )}
      </div>
    </div>
  );
};
