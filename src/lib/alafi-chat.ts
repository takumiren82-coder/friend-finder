import { alafiAction, alafiLocalReply } from "@/lib/alafi-local";
import type { AlafiLangSetting } from "@/lib/alafi-voice";

// Shared "ask Alafi" pipeline used by the orb voice mode and her chat
// screen: on-device quick actions first (calculator, coin, jokes… —
// instant, no network), then the real brain at POST /api/alafi
// (Cloudflare Workers AI), then the on-device rule brain as fallback.
// `brain` reports honestly which one answered.

export interface AlafiMsg {
  role: "user" | "assistant";
  content: string;
}

export async function askAlafi(
  history: AlafiMsg[],
  lang: AlafiLangSetting,
): Promise<{ reply: string; brain: "workers-ai" | "offline" }> {
  const last = history[history.length - 1];
  if (!last || last.role !== "user") {
    return { reply: alafiLocalReply("", lang), brain: "offline" };
  }
  const actionReply = alafiAction(last.content);
  if (actionReply) return { reply: actionReply, brain: "offline" };
  try {
    const res = await fetch("/api/alafi", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: history, lang }),
    });
    if (res.ok) {
      const data = (await res.json()) as { reply?: string | null };
      if (data.reply) return { reply: data.reply, brain: "workers-ai" };
    }
  } catch {
    /* fall through to the on-device brain */
  }
  return { reply: alafiLocalReply(last.content, lang), brain: "offline" };
}
