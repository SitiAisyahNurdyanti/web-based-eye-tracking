// Menerima baris log aktivitas dari browser (lib/liveLog.ts) lalu mencetaknya
// ke terminal tempat `npm run dev` / `npm start` berjalan. Tidak disimpan.

const MAX_LINES = 200;
const MAX_LINE_LENGTH = 500;

export async function POST(request: Request) {
  let lines: unknown;
  try {
    lines = (await request.json())?.lines;
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!Array.isArray(lines)) return new Response(null, { status: 400 });
  for (const line of lines.slice(0, MAX_LINES)) {
    if (typeof line !== "string") continue;
    const raw = line.slice(0, MAX_LINE_LENGTH);
    const warn = raw.includes(" ⚠ ");
    // Terminal Windows sering salah menampilkan simbol, jadi diganti ASCII.
    const text = raw.replace(/ ⚠ /g, " [!] ").replace(/·/g, "|").replace(/→/g, "->").replace(/°/g, " deg").replace(/–/g, "-");
    // Baris peringatan diberi warna kuning di terminal.
    console.log(warn ? `\x1b[33m[ET] ${text}\x1b[0m` : `[ET] ${text}`);
  }
  return new Response(null, { status: 204 });
}
