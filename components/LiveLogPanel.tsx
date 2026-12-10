"use client";

// Panel log aktivitas live (lib/liveLog.ts), dipasang di semua halaman.
// Buka/tutup: Ctrl+Shift+L, atau tombol "Log" kecil di pojok kiri bawah
// (tombol disembunyikan saat layar penuh supaya tidak mengganggu peserta).

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { downloadText } from "@/lib/eyetracking/csv";
import {
  clearLiveLog,
  formatLogLine,
  getLiveLog,
  getServerLiveLog,
  liveLogText,
  subscribeLiveLog,
} from "@/lib/liveLog";

const SHOWN = 150;

export default function LiveLogPanel() {
  const entries = useSyncExternalStore(subscribeLiveLog, getLiveLog, getServerLiveLog);
  const [open, setOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, []);

  // Selalu gulir ke baris terbaru.
  useEffect(() => {
    if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [entries, open]);

  if (!open) {
    if (fullscreen) return null;
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Log aktivitas (Ctrl+Shift+L)"
        className="fixed bottom-3 left-3 z-[100] rounded-full bg-gray-800/80 px-3 py-1 font-mono text-xs text-white hover:bg-gray-800"
      >
        Log ({entries.length})
      </button>
    );
  }

  const shown = entries.slice(-SHOWN);
  return (
    <div className="fixed bottom-3 left-3 z-[100] flex h-[300px] w-[520px] max-w-[calc(100vw-24px)] flex-col rounded-lg bg-gray-900/95 font-mono text-[11px] text-gray-100 shadow-xl">
      <div className="flex items-center gap-2 border-b border-gray-700 px-3 py-1.5">
        <span className="flex-1 font-semibold">Log aktivitas · {entries.length} baris</span>
        <button
          type="button"
          className="rounded px-2 py-0.5 hover:bg-gray-700"
          onClick={() => downloadText(liveLogText(), `log_aktivitas_${Date.now()}.txt`, "text/plain")}
        >
          Unduh
        </button>
        <button type="button" className="rounded px-2 py-0.5 hover:bg-gray-700" onClick={clearLiveLog}>
          Bersihkan
        </button>
        <button type="button" aria-label="Tutup log" className="rounded px-2 py-0.5 hover:bg-gray-700" onClick={() => setOpen(false)}>
          ✕
        </button>
      </div>
      <div ref={listRef} className="flex-1 overflow-y-auto px-3 py-2">
        {shown.length === 0 && <p className="text-gray-400">Belum ada aktivitas.</p>}
        {shown.map((e, i) => (
          <div key={`${e.t}-${i}`} className={e.level === "warn" ? "text-amber-300" : ""}>
            {formatLogLine(e)}
          </div>
        ))}
      </div>
    </div>
  );
}
