// Alafi neural TTS — Microsoft Edge "Read Aloud" voices, called server-side
// from the /api/alafi-tts route. This replaces the robotic browser
// speechSynthesis voice with real neural voices:
//   Hindi   → hi-IN-SwaraNeural   (default)
//   English → en-IN-NeerjaNeural
//
// Protocol (the public edge-tts protocol):
//  1. Sec-MS-GEC token = uppercase hex SHA-256 of
//     "<windows-ticks rounded down to 300 s><trusted client token>".
//     Windows ticks = (unixSeconds + 11644473600) * 10^7.
//  2. Open a WebSocket to speech.platform.bing.com/.../readaloud/edge/v1
//     with that token. In a Cloudflare Worker there is no WebSocket
//     constructor for clients — the supported trick is fetch() with an
//     `Upgrade: websocket` header and then `response.webSocket.accept()`.
//  3. Send a speech.config text frame (mp3 output format), then an SSML
//     text frame. Audio arrives in binary frames: 2-byte big-endian
//     header length, header text, then the mp3 bytes. The stream ends
//     with a text frame whose headers contain `Path:turn.end`.

const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const GEC_VERSION = "1-143.0.3650.75";
const WSS_HOST =
  "speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1";
const EDGE_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0";
const EDGE_ORIGIN = "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold";

export const ALAFI_VOICES = {
  hi: { voice: "hi-IN-SwaraNeural", lang: "hi-IN" },
  en: { voice: "en-IN-NeerjaNeural", lang: "en-IN" },
} as const;

export type AlafiLang = keyof typeof ALAFI_VOICES;

async function secMsGec(): Promise<string> {
  const unixSec = Math.floor(Date.now() / 1000);
  let ticks = BigInt(unixSec + 11644473600) * 10000000n;
  ticks -= ticks % 3000000000n; // round down to the nearest 300 seconds
  const data = new TextEncoder().encode(ticks.toString() + TRUSTED_CLIENT_TOKEN);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

interface WorkerWebSocket {
  accept: () => void;
  send: (data: string) => void;
  close: (code?: number, reason?: string) => void;
  addEventListener: (
    type: string,
    listener: (ev: { data?: unknown }) => void,
  ) => void;
}

/** Error carrying the stage that failed, for honest diagnostics. */
export class EdgeTtsError extends Error {
  stage: string;
  constructor(stage: string, message: string) {
    super(message);
    this.stage = stage;
  }
}

async function connectEdgeWs(): Promise<WorkerWebSocket> {
  const gec = await secMsGec();
  const query =
    `?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}` +
    `&Sec-MS-GEC=${gec}&Sec-MS-GEC-Version=${GEC_VERSION}`;
  const headers: Record<string, string> = {
    Upgrade: "websocket",
    Pragma: "no-cache",
    "Cache-Control": "no-cache",
    Origin: EDGE_ORIGIN,
    "User-Agent": EDGE_UA,
    "Accept-Language": "en-US,en;q=0.9",
  };
  // Workers' fetch-upgrade pattern is documented against https:// URLs;
  // try that first, then the wss:// spelling. Each attempt is abort-bounded
  // — an unbounded fetch() here hung the whole route in production
  // (Workers fetch has no default timeout).
  let lastStatus = "n/a";
  const attempts: string[] = [];
  for (const scheme of ["https", "wss"]) {
    const ctl = new AbortController();
    const killer = setTimeout(() => ctl.abort(), 7000);
    try {
      const res = await fetch(`${scheme}://${WSS_HOST}${query}`, {
        headers,
        signal: ctl.signal,
      });
      const ws = (res as unknown as { webSocket?: WorkerWebSocket }).webSocket;
      if (ws) {
        ws.accept();
        return ws;
      }
      attempts.push(`${scheme}:${res.status}`);
    } catch (e) {
      attempts.push(`${scheme}:${e instanceof Error ? e.name : "error"}`);
    } finally {
      clearTimeout(killer);
    }
  }
  lastStatus = attempts.join(" ");
  throw new EdgeTtsError(
    "connect",
    `Edge TTS: WebSocket upgrade failed (${lastStatus})`,
  );
}

/**
 * Synthesize `text` with an Edge neural voice. Returns the mp3 bytes.
 * Throws on any failure so the route can fall back to Workers AI TTS.
 */
export async function synthesizeWithEdgeTts(opts: {
  text: string;
  lang: AlafiLang;
  /** prosody rate percent, e.g. +5 means 5% faster */
  ratePct?: number;
}): Promise<Uint8Array> {
  const { voice, lang } = ALAFI_VOICES[opts.lang];
  const ratePct = Math.max(-50, Math.min(50, Math.round(opts.ratePct ?? 0)));
  const rate = `${ratePct >= 0 ? "+" : ""}${ratePct}%`;
  const ws = await connectEdgeWs();

  const requestId = crypto.randomUUID().replace(/-/g, "");
  const timestamp = new Date().toString();
  const config =
    `X-Timestamp: ${timestamp}\r\n` +
    "Content-Type: application/json; charset=utf-8\r\n" +
    "Path: speech.config\r\n\r\n" +
    JSON.stringify({
      context: {
        synthesis: {
          audio: {
            metadataoptions: {
              sentenceBoundaryEnabled: "false",
              wordBoundaryEnabled: "false",
            },
            outputFormat: "audio-24khz-48kbitrate-mono-mp3",
          },
        },
      },
    });
  const ssml =
    `X-RequestId: ${requestId}\r\n` +
    "Content-Type: application/ssml+xml\r\n" +
    `X-Timestamp: ${timestamp}\r\n` +
    "Path: ssml\r\n\r\n" +
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}">` +
    `<voice name="${voice}">` +
    `<prosody pitch="+0Hz" rate="${rate}" volume="+0%">${escapeXml(opts.text)}</prosody>` +
    `</voice></speak>`;

  return await new Promise<Uint8Array>((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      fn();
    };
    const timer = setTimeout(
      () =>
        finish(() =>
          reject(new EdgeTtsError("stream", "Edge TTS: timed out waiting for audio")),
        ),
      15000,
    );

    ws.addEventListener("message", (ev) => {
      const data = ev.data;
      if (typeof data === "string") {
        if (data.includes("Path:turn.end")) {
          finish(() => {
            if (!chunks.length) {
              reject(new EdgeTtsError("stream", "Edge TTS: no audio received"));
              return;
            }
            const total = chunks.reduce((n, c) => n + c.length, 0);
            const out = new Uint8Array(total);
            let off = 0;
            for (const c of chunks) {
              out.set(c, off);
              off += c.length;
            }
            resolve(out);
          });
        }
        return;
      }
      // Binary frame: [2-byte BE header length][header text][audio bytes]
      const buf =
        data instanceof ArrayBuffer
          ? new Uint8Array(data)
          : data instanceof Uint8Array
            ? data
            : null;
      if (!buf || buf.length < 2) return;
      const headerLen = (buf[0] << 8) | buf[1];
      if (buf.length > 2 + headerLen) chunks.push(buf.subarray(2 + headerLen));
    });
    ws.addEventListener("error", () =>
      finish(() => reject(new EdgeTtsError("stream", "Edge TTS: socket error"))),
    );
    ws.addEventListener("close", () =>
      finish(() =>
        reject(new EdgeTtsError("stream", "Edge TTS: socket closed before turn.end")),
      ),
    );

    try {
      ws.send(config);
      ws.send(ssml);
    } catch (e) {
      finish(() =>
        reject(
          new EdgeTtsError(
            "send",
            e instanceof Error ? e.message : String(e),
          ),
        ),
      );
    }
  });
}
