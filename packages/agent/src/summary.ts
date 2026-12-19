import { tf, type SupportedLanguage } from "@klikn/shared";
import type { VendorAnswers } from "./vendor-types.js";

export function vendorSummaryText(language: SupportedLanguage, answers: VendorAnswers): string {
  return tf(language, "vendorSummary", {
    available: answers.available,
    price: answers.price ?? "-",
    delivery: answers.delivery,
  });
}
