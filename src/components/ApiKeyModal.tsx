"use client";

import { useState } from "react";
import { KeyRound, X, ExternalLink, Check, Trash2 } from "lucide-react";

interface ApiKeyModalProps {
  open: boolean;
  currentKey: string;
  onSave: (key: string) => void;
  onClose: () => void;
  reason?: string | null;
}

export function ApiKeyModal({
  open,
  currentKey,
  onSave,
  onClose,
  reason,
}: ApiKeyModalProps) {
  const [value, setValue] = useState(currentKey);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(value.trim());
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Gemini API Key"
        className="w-full max-w-md rounded-xl border border-white/12 bg-[#11161A] p-6 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#38D9A9]/15 text-[#38D9A9]">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">
                Gemini API Key (BYOK)
              </h3>
              <p className="text-xs text-zinc-400">
                Powers Gemini 4 Neon video + audio analysis
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/8 hover:text-white transition cursor-pointer"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {reason && (
          <div className="mb-4 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
            {reason}
          </div>
        )}

        <p className="text-[13px] leading-relaxed text-zinc-300 mb-4">
          The built-in demo runs with zero setup. To analyze your own video or
          webcam recording with <span className="font-mono text-white">gemini-4-neon</span>,
          paste your Google AI Studio key below. It stays in your browser&apos;s{" "}
          <span className="font-mono text-zinc-200">localStorage</span> and is never stored on any server.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="gemini-key-input"
              className="block text-xs font-medium text-zinc-400 mb-1.5"
            >
              API Key
            </label>
            <input
              id="gemini-key-input"
              type="password"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="AIza... or AQ..."
              autoFocus
              className="w-full rounded-lg border border-white/12 bg-[#090C0E] px-3 py-2.5 font-mono text-sm text-white placeholder:text-zinc-600 focus:border-[#38D9A9] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition"
            >
              Get a key in AI Studio
              <ExternalLink className="h-3.5 w-3.5" />
            </a>

            <div className="flex items-center gap-2">
              {currentKey && (
                <button
                  type="button"
                  onClick={() => {
                    setValue("");
                    onSave("");
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-red-500/15 hover:text-red-200 hover:border-red-400/30 transition cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#38D9A9] px-3.5 py-2 text-xs font-semibold text-[#081214] hover:bg-[#4ce6b8] transition cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                Save Key
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
