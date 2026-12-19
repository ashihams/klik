import type { SupportedLanguage } from "./language.js";

export const I18N_KEYS = ["greeting", "goodbye", "repeatPrompt", "pressNine"] as const;

export type I18nKey = (typeof I18N_KEYS)[number];

const STRINGS: Record<SupportedLanguage, Record<I18nKey, string>> = {
  hi: {
    greeting: "नमस्ते, मैं क्लिक्न हूँ। बताइए, मैं कैसे मदद करूँ? दोहराने के लिए 9 दबाइए।",
    goodbye: "ठीक है, मैं कॉल बंद कर रही हूँ। नमस्ते।",
    repeatPrompt: "मैं पिछली बात दोहरा रही हूँ।",
    pressNine: "दोहराने के लिए 9 दबाइए।",
  },
  en: {
    greeting: "Hello, this is Klikn. How can I help? Press 9 to repeat.",
    goodbye: "Alright, I am ending the call. Goodbye.",
    repeatPrompt: "I am repeating the last message.",
    pressNine: "Press 9 to repeat.",
  },
};

export function t(language: SupportedLanguage, key: I18nKey): string {
  return STRINGS[language][key];
}
