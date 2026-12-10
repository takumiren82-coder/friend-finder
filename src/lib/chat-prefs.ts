// Per-chat moderation preferences for 1:1 chats: Block / Ignore (mute) /
// Archive. Stored locally per chat id (the partner key used in the route),
// shaped so it can move to the backend later.

const KEY = "nealth_chat_prefs_v1";

export interface ChatPrefs {
  blocked: string[];
  ignored: string[];
  archived: string[];
}

function load(): ChatPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<ChatPrefs>;
      return {
        blocked: p.blocked ?? [],
        ignored: p.ignored ?? [],
        archived: p.archived ?? [],
      };
    }
  } catch {
    /* ignore */
  }
  return { blocked: [], ignored: [], archived: [] };
}

function save(p: ChatPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

export function getChatPrefs(): ChatPrefs {
  return load();
}

export function isBlocked(id: string) {
  return load().blocked.includes(id);
}
export function isIgnored(id: string) {
  return load().ignored.includes(id);
}
export function isArchived(id: string) {
  return load().archived.includes(id);
}

function toggle(list: "blocked" | "ignored" | "archived", id: string): boolean {
  const p = load();
  const has = p[list].includes(id);
  p[list] = has ? p[list].filter((x) => x !== id) : [...p[list], id];
  save(p);
  return !has;
}

export const toggleBlocked = (id: string) => toggle("blocked", id);
export const toggleIgnored = (id: string) => toggle("ignored", id);
export const toggleArchived = (id: string) => toggle("archived", id);

export function clearChatPrefs() {
  save({ blocked: [], ignored: [], archived: [] });
}
