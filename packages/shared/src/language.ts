/** Hindi verb agreement follows the assistant's gender. Stage 3 prompts must state it. */
export const ASSISTANT_GENDER = "female" as const;

export type AssistantGender = typeof ASSISTANT_GENDER;

export type SupportedLanguage = "hi" | "en";

export interface LanguageConfig {
  code: SupportedLanguage;
  bcp47: string;
  label: string;
  assistantGender: AssistantGender;
}

export const LANGUAGES: Record<SupportedLanguage, LanguageConfig> = {
  hi: {
    code: "hi",
    bcp47: "hi-IN",
    label: "Hindi",
    assistantGender: ASSISTANT_GENDER,
  },
  en: {
    code: "en",
    bcp47: "en-IN",
    label: "English",
    assistantGender: ASSISTANT_GENDER,
  },
};

export const DEFAULT_LANGUAGE: SupportedLanguage = "hi";

export function languageConfig(code: SupportedLanguage): LanguageConfig {
  return LANGUAGES[code];
}
