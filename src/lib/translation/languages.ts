// The 7 languages supported by the first release of live call translation.
// Kept deliberately small — every entry is verified against the actual
// capabilities of the speech + translation models we call.

export type LangCode = "en" | "fil" | "ja" | "ko" | "zh" | "hi" | "ur";

export interface LangDef {
  code: LangCode;
  /** ISO-639-1 hint accepted by the speech model, or null to auto-detect. */
  sttHint: string | null;
  label: string;
  native: string;
}

export const LANGUAGES: LangDef[] = [
  { code: "en", sttHint: "en", label: "English", native: "English" },
  { code: "fil", sttHint: "tl", label: "Filipino", native: "Filipino / Tagalog" },
  { code: "ja", sttHint: "ja", label: "Japanese", native: "日本語" },
  { code: "ko", sttHint: "ko", label: "Korean", native: "한국어" },
  { code: "zh", sttHint: "zh", label: "Chinese", native: "中文" },
  { code: "hi", sttHint: "hi", label: "Hindi", native: "हिन्दी" },
  { code: "ur", sttHint: "ur", label: "Urdu", native: "اردو" },
];

export const LANG_MAP: Record<LangCode, LangDef> = LANGUAGES.reduce(
  (acc, l) => {
    acc[l.code] = l;
    return acc;
  },
  {} as Record<LangCode, LangDef>,
);

export function isLangCode(v: unknown): v is LangCode {
  return typeof v === "string" && v in LANG_MAP;
}

/**
 * Script preference for the translated text we display.
 * "roman" renders Hindi/Urdu in Roman script ("Main tumse baat kar raha hoon"),
 * which is a display choice — never a separate spoken language.
 */
export type Script = "native" | "roman";

export function scriptSupported(code: LangCode) {
  return code === "hi" || code === "ur";
}
