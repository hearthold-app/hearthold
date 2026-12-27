/** A text to compare: without accents nor capitals. The rules of confidentiality and the names of members have their own, on purpose. */
export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
