/** Deja solo lo que saben escribir las fuentes estándar de un PDF (incluye €, comillas y rayas). */
export function sanitizeWinAnsi(input: string): string {
  return input
    .normalize('NFC')
    .replace(/[\u2010\u2011\u2212]/g, '-')
    .replace(/[\u2000-\u200A\u202F]/g, ' ')
    .replace(/\u2192/g, '->')
    .replace(
      /[^\x20-\x7E\xA0-\xFF\n\r\t\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178]/g,
      ''
    );
}
