/**
 * Speaking a job instead of typing it.
 *
 * The browser's own speech recognition turns speech into text (Google's service
 * in Chrome and Edge, Apple's in Safari). We only ever receive the text, which
 * then goes through the same AI request as typed text. Firefox has no speech
 * recognition, so the button is hidden there.
 */

/** The parts of the Web Speech API used here. Not in TypeScript's DOM types. */
export type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
export type RecognitionEvent = {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
};
export interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionConstructor = new () => Recognition;

export function recognitionClass(): RecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** The invoice languages, as the regional codes speech recognition expects. */
export const SPEECH_LOCALES: Record<string, string> = {
  en: "en-US",
  ar: "ar-SA",
  de: "de-DE",
  es: "es-ES",
  fr: "fr-FR",
  hi: "hi-IN",
  it: "it-IT",
  nl: "nl-NL",
  pt: "pt-BR",
  tr: "tr-TR",
  ur: "ur-PK",
  zh: "zh-CN",
};

/** The language to listen for first: the browser's own, if we have it. */
export function defaultSpeechLanguage(browserLanguages: readonly string[]): string {
  for (const tag of browserLanguages) {
    const code = tag.toLowerCase().split("-")[0];
    if (code in SPEECH_LOCALES) return code;
  }
  return "en";
}

/**
 * Everything heard so far. Recognition reports finished phrases and a guess at
 * the one still being spoken; both are shown, so the words appear as they are
 * said, but only finished phrases are certain.
 */
export function transcriptOf(results: ArrayLike<RecognitionResult>): string {
  const parts: string[] = [];
  for (let i = 0; i < results.length; i++) {
    const phrase = results[i][0].transcript.trim();
    if (phrase) parts.push(phrase);
  }
  return parts.join(" ");
}

/** Put what was said after anything already typed, within the length limit. */
export function combine(typed: string, spoken: string, limit?: number): string {
  const text = [typed.trim(), spoken.trim()].filter(Boolean).join(" ");
  return limit ? text.slice(0, limit) : text;
}

/** What to tell someone when listening fails. Null for a silent stop. */
export function speechErrorMessage(code: string): string | null {
  switch (code) {
    case "aborted":
      return null;
    case "not-allowed":
    case "service-not-allowed":
      return "The microphone is blocked. Allow it from the icon in your browser's address bar, then try again.";
    case "audio-capture":
      return "No microphone was found. Check one is connected, then try again.";
    case "no-speech":
      return "We didn't hear anything. Try again and speak after pressing the button.";
    case "network":
      return "Voice needs an internet connection. Check yours, or type the work instead.";
    case "language-not-supported":
      return "Your browser can't listen in that language. Choose another, or type instead.";
    default:
      return "Listening stopped unexpectedly. Try again, or type the work instead.";
  }
}
