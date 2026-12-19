import type { SupportedLanguage } from "./language.js";

export const I18N_KEYS = [
  "greeting",
  "goodbye",
  "repeatPrompt",
  "pressNine",
  "confirmVendorCheck",
  "confirmBridge",
  "pleaseWait",
  "holdPrompt",
  "vendorDisclose",
  "vendorSummary",
  "vendorNoStock",
  "vendorNoAnswer",
  "vendorDeclined",
  "connectingUser",
  "connectingVendor",
  "dailyLimit",
] as const;

export type I18nKey = (typeof I18N_KEYS)[number];

const STRINGS: Record<SupportedLanguage, Record<I18nKey, string>> = {
  hi: {
    greeting: "नमस्ते, मैं क्लिक्न हूँ। बताइए, मैं कैसे मदद करूँ? दोहराने के लिए 9 दबाइए।",
    goodbye: "ठीक है, मैं कॉल बंद कर रही हूँ। नमस्ते।",
    repeatPrompt: "मैं पिछली बात दोहरा रही हूँ।",
    pressNine: "दोहराने के लिए 9 दबाइए।",
    confirmVendorCheck: "क्या मैं दुकान को फ़ोन करूँ? हाँ के लिए 1, ना के लिए 2 दबाइए।",
    confirmBridge: "क्या मैं आपको दुकान से जोड़ दूँ? हाँ के लिए 1, अगली दुकान के लिए 2 दबाइए।",
    pleaseWait: "कृपया प्रतीक्षा करें, मैं दुकान से पूछ रही हूँ।",
    holdPrompt: "अभी भी दुकान से बात हो रही है। कृपया प्रतीक्षा करें।",
    vendorDisclose:
      "नमस्ते, मैं क्लिक्न की स्वचालित सहायक हूँ। ग्राहक के लिए उपलब्धता, कीमत और डिलीवरी पूछ रही हूँ।",
    vendorSummary: "दुकान ने बताया: {available}। कीमत {price}। डिलीवरी {delivery}।",
    vendorNoStock: "दुकान ने कहा स्टॉक नहीं है। अगली दुकान के लिए 2 दबाइए।",
    vendorNoAnswer: "दुकान ने फ़ोन नहीं उठाया। अगली दुकान के लिए 2 दबाइए।",
    vendorDeclined: "ठीक है, मैं दुकान को फ़ोन नहीं करूँगी।",
    connectingUser: "अब आपको दुकान से जोड़ रही हूँ।",
    connectingVendor: "अब आपको ग्राहक से जोड़ रही हूँ।",
    dailyLimit: "आज की कॉल सीमा पूरी हो गई है। कल फिर कोशिश करें।",
  },
  en: {
    greeting: "Hello, this is Klikn. How can I help? Press 9 to repeat.",
    goodbye: "Alright, I am ending the call. Goodbye.",
    repeatPrompt: "I am repeating the last message.",
    pressNine: "Press 9 to repeat.",
    confirmVendorCheck: "Shall I call the shop? Press 1 for yes, 2 for no.",
    confirmBridge: "Shall I connect you to the shop? Press 1 for yes, 2 for the next shop.",
    pleaseWait: "Please wait, I am asking the shop.",
    holdPrompt: "I am still talking to the shop. Please wait.",
    vendorDisclose:
      "Hello, I am Klikn's automated assistant. I am asking about availability, price, and delivery.",
    vendorSummary: "The shop said: {available}. Price {price}. Delivery {delivery}.",
    vendorNoStock: "The shop said it is out of stock. Press 2 for the next shop.",
    vendorNoAnswer: "The shop did not answer. Press 2 for the next shop.",
    vendorDeclined: "Alright, I will not call the shop.",
    connectingUser: "I am connecting you to the shop now.",
    connectingVendor: "I am connecting you to the customer now.",
    dailyLimit: "Today's call limit is finished. Please try again tomorrow.",
  },
};

export function t(language: SupportedLanguage, key: I18nKey): string {
  return STRINGS[language][key];
}

export function tf(
  language: SupportedLanguage,
  key: I18nKey,
  vars: Record<string, string>,
): string {
  return t(language, key).replace(/\{(\w+)\}/g, (_, name: string) => vars[name] ?? "");
}
