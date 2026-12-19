import type { SupportedLanguage } from "@klikn/shared";

const RELATION_MAP: Record<SupportedLanguage, Record<string, string>> = {
  hi: {
    beti: "daughter",
    बेटी: "daughter",
    beta: "son",
    betaa: "son",
    बेटा: "son",
    maa: "mother",
    maan: "mother",
    mummy: "mother",
    माँ: "mother",
    मां: "mother",
    papa: "father",
    pita: "father",
    पापा: "father",
    पिता: "father",
    pati: "husband",
    पति: "husband",
    patni: "wife",
    पत्नी: "wife",
    bhai: "brother",
    भाई: "brother",
    behen: "sister",
    bahan: "sister",
    बहन: "sister",
    doctor: "doctor",
    daktar: "doctor",
    डॉक्टर: "doctor",
  },
  en: {
    daughter: "daughter",
    son: "son",
    mother: "mother",
    mom: "mother",
    mum: "mother",
    father: "father",
    dad: "father",
    husband: "husband",
    wife: "wife",
    brother: "brother",
    sister: "sister",
    doctor: "doctor",
  },
};

export function canonicalRelation(language: SupportedLanguage, value: string): string {
  const key = value.trim().toLowerCase();
  return RELATION_MAP[language][key] ?? RELATION_MAP.en[key] ?? RELATION_MAP.hi[key] ?? key;
}

export function extractRelation(language: SupportedLanguage, query: string): string | undefined {
  const tokens = tokenize(query);
  for (const token of tokens) {
    const mapped =
      RELATION_MAP[language][token] ?? RELATION_MAP.en[token] ?? RELATION_MAP.hi[token];
    if (mapped) return mapped;
  }
  return undefined;
}

export function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length > 0);
}
