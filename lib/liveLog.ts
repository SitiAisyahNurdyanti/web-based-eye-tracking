// Log aktivitas live untuk peneliti: setiap kejadian penting (ganti tahap,
// titik kalibrasi, wajah hilang, FPS, pindah halaman LMS, klik, AOI yang
// dilihat, ...) dicetak ke console browser (F12 -> Console, filter "ET") dan
// disimpan di memori tab untuk panel log (Ctrl+Shift+L) & tombol unduh.
//
// Setiap baris juga dikirim (per ~1 detik) ke app/api/log, yang mencetaknya
// di terminal `npm run dev` / `npm start`.
//
// Ini hanya alat pantau. Data penelitian tetap dari CSV masing-masing sesi.

export type LiveLogLevel = "info" | "warn";

export type LiveLogEntry = {
  t: number; // epoch ms
  scope: string;
  level: LiveLogLevel;
  msg: string;
};

const MAX_ENTRIES = 2000;
const TERMINAL_ENDPOINT = "/api/log";
const FLUSH_MS = 1000;
const EMPTY: LiveLogEntry[] = [];

let entries: LiveLogEntry[] = EMPTY;
const listeners = new Set<() => void>();
let pending: string[] = [];
let flushTimer: number | undefined;

// Kirim baris yang menumpuk ke terminal. Gagal (mis. server mati) = diabaikan.
function flushToTerminal(): void {
  flushTimer = undefined;
  if (pending.length === 0) return;
  const body = JSON.stringify({ lines: pending });
  pending = [];
  fetch(TERMINAL_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => {});
}

function queueForTerminal(line: string): void {
  pending.push(line);
  if (flushTimer === undefined) flushTimer = window.setTimeout(flushToTerminal, FLUSH_MS);
}

// Sisa log tetap terkirim saat tab ditutup / pindah.
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushToTerminal);
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

export function formatLogTime(t: number): string {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

export function formatLogLine(e: LiveLogEntry): string {
  return `${formatLogTime(e.t)} [${e.scope}]${e.level === "warn" ? " ⚠" : ""} ${e.msg}`;
}

export function liveLog(scope: string, msg: string, level: LiveLogLevel = "info"): void {
  if (typeof window === "undefined") return;
  const entry: LiveLogEntry = { t: Date.now(), scope, level, msg };
  // Array baru setiap kali, supaya useSyncExternalStore tahu ada perubahan.
  entries = entries.length >= MAX_ENTRIES ? [...entries.slice(1), entry] : [...entries, entry];
  const print = level === "warn" ? console.warn : console.info;
  const line = formatLogLine(entry);
  print(`%cET%c ${line}`, "background:#3D348B;color:#fff;padding:0 4px;border-radius:3px", "");
  queueForTerminal(line);
  listeners.forEach((l) => l());
}

export function subscribeLiveLog(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getLiveLog = () => entries;
export const getServerLiveLog = () => EMPTY;

export function clearLiveLog(): void {
  entries = EMPTY;
  listeners.forEach((l) => l());
}

export function liveLogText(): string {
  return entries.map(formatLogLine).join("\n");
}
