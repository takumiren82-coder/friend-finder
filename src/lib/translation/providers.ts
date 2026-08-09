// Provider abstraction for the live call translation pipeline.
//
// The pipeline is deliberately split into three replaceable layers so a better
// (or self-hosted) engine can be dropped in later without touching the call
// code:
//
//   StreamingAudioProvider  – captures a live MediaStream into short PCM
//                             segments using voice-activity detection.
//   TranslationProvider     – speech segment -> { source text, translated text }
//   VoiceProvider           – translated text -> speech in the SPEAKER'S OWN
//                             voice identity (cross-lingual voice cloning).
//
// IMPORTANT / HONEST LIMITATION:
// There is currently no free or bundled engine available to this app that can
// reproduce a specific person's voice identity in another language. We refuse
// to silently substitute a generic AI voice, so `activeVoiceProvider` is null
// and the voice layer reports itself as unavailable. Translation is delivered
// as live text while the original call audio keeps playing. Registering a real
// voice-cloning provider (paid API or a self-hosted XTTS/OpenVoice server) is
// the only change needed to complete voice-to-voice output.

import type { LangCode, Script } from "./languages";

export interface SpeechSegment {
  /** 16 kHz mono WAV bytes, base64 (no data-url prefix). */
  audioBase64: string;
  /** Rough duration in ms, used for backlog control. */
  durationMs: number;
  /** True when flushed mid-utterance (speaker is still talking). */
  partial: boolean;
}

export interface TranslationResult {
  source: string;
  translated: string;
}

export interface TranslationProvider {
  id: string;
  translateSegment(input: {
    segment: SpeechSegment;
    from: LangCode;
    to: LangCode;
    script: Script;
    signal?: AbortSignal;
  }): Promise<TranslationResult>;
}

export interface VoiceProvider {
  id: string;
  /** Whether this provider can preserve the speaker's own voice identity. */
  preservesVoiceIdentity: boolean;
  /** Enrol / reference the speaker's consented voice for this session. */
  prepare(input: { sessionId: string; sampleBase64: string }): Promise<void>;
  /** Synthesize translated text in the enrolled voice. Returns audio bytes. */
  speak(input: { sessionId: string; text: string; lang: LangCode }): Promise<ArrayBuffer>;
  release(sessionId: string): void;
}

export type VoiceLayerStatus =
  | { available: true; providerId: string }
  | { available: false; reason: string };

/**
 * No voice-preserving provider is registered. Do NOT register a generic-voice
 * TTS here — the requirement is voice identity preservation, and a generic
 * voice would be a silent downgrade.
 */
export const activeVoiceProvider: VoiceProvider | null = null;

export function voiceLayerStatus(): VoiceLayerStatus {
  if (activeVoiceProvider?.preservesVoiceIdentity) {
    return { available: true, providerId: activeVoiceProvider.id };
  }
  return {
    available: false,
    reason:
      "Voice preservation is not enabled: no voice-identity provider is connected, and a generic AI voice is intentionally not substituted.",
  };
}
