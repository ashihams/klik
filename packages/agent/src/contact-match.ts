import Fuse from "fuse.js";
import type { SupportedLanguage } from "@klikn/shared";
import type { ContactMatch, ContactRecord } from "./contact-types.js";
import { canonicalRelation, extractRelation } from "./relations.js";

export function matchContacts(
  contacts: ContactRecord[],
  query: string,
  language: SupportedLanguage,
): ContactMatch[] {
  const relation = extractRelation(language, query);
  const ranked = relation
    ? contacts.filter((contact) => canonicalRelation(language, contact.relation) === relation)
    : [];
  const fuse = new Fuse(contacts, {
    keys: ["name", "aliases", "relation"],
    includeScore: true,
    threshold: 0.4,
    ignoreLocation: true,
  });
  const fuzzy = fuse.search(query).map((result) => result.item);
  const merged: ContactRecord[] = [];
  for (const contact of [...ranked, ...fuzzy]) {
    if (!merged.some((item) => item.contactId === contact.contactId)) {
      merged.push(contact);
    }
  }
  return merged.slice(0, 3).map(toMatch);
}

export function primaryEmergency(contacts: ContactRecord[]): ContactMatch | undefined {
  const found = contacts.find((contact) => contact.isEmergency);
  return found ? toMatch(found) : undefined;
}

function toMatch(contact: ContactRecord): ContactMatch {
  return {
    contactId: contact.contactId,
    name: contact.name,
    relation: contact.relation,
    number: contact.number,
    isEmergency: contact.isEmergency,
  };
}
