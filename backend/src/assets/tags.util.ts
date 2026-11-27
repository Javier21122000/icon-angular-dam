/** Forma canonica di un tag: minuscolo, spazi esterni rimossi e interni compattati. */
export function normalizeTag(tag: string): string {
  return tag.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Tag normalizzati, senza vuoti e senza duplicati, nell'ordine originale. */
export function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags.map(normalizeTag).filter(Boolean))];
}
