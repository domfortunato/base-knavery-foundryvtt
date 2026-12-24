/**
 * Words that change with the language (localization plan, Phase 1, 2026-11-15): plurals by the
 * user's language, lists joined the language's way, numbers with its separators.
 *
 * Plural keys follow core's convention (Foundry's own SUPPORT.UnavailableDocuments): the key is a
 * section whose forms are the Intl.PluralRules categories, `one`, `two`, `few`, `many`, `other`.
 * English gives `one` and `other`; a language gives the forms it needs, and `other` stands in for
 * any form it leaves out.
 *
 * Also the three text helpers every module imports: L, F and esc. Keep the name F:
 * tools/dev/i18n-check.mjs finds the placeholders a key is given by matching `F(`.
 * This file imports nothing and touches Foundry's globals only when called, so any module can
 * import it without a cycle.
 */

/** The user's language's string for `key`. */
export const L = (key) => game.i18n.localize(key);

/** The user's language's string for `key`, its {placeholders} filled from `data`. */
export const F = (key, data) => game.i18n.format(key, data);

/** Text made safe to put in HTML; null and undefined become "". */
export const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));

/** The plural form of `key` for `count`, formatted with `{n}` = count (in the language's digits) and `data`. */
export const P = (key, count, data = {}) => {
  const form = game.i18n.pluralRules.select(Math.abs(Number(count) || 0));
  const id = game.i18n.has(`${key}.${form}`) ? `${key}.${form}` : `${key}.other`;
  return game.i18n.format(id, { n: typeof count === "number" ? num(count) : count, ...data });
};

/**
 * The plural form's key for `count`, for a notification that passes `{format}` so core escapes the values: pass
 * `n` in the format yourself (`num(count)`).
 */
export const pluralKey = (key, count) => {
  const form = game.i18n.pluralRules.select(Math.abs(Number(count) || 0));
  return game.i18n.has(`${key}.${form}`) ? `${key}.${form}` : `${key}.other`;
};

/** A list in the user's language: "a, b and c" (or "a, b or c" with type "disjunction"). */
export const listOf = (items, type = "conjunction") => game.i18n.getListFormatter({ type }).format([...items].map(String));

/** A whole number in the user's language, with its thousands separator. */
export const num = (n) => Math.round(Number(n) || 0).toLocaleString(game.i18n.lang);

/**
 * A list's text with each short item kept on one line: split at ", ", an item of up to three words in a
 * `.kn-hint-item` span (white-space: nowrap), a longer one left free to break. With `text-wrap: balance` a
 * wrapped tagline then breaks only between its items, on lines of even length, never leaving one or two words
 * alone on the last line (user, 2026-12-23). Text with no ", " comes back as it was, escaped.
 */
export const keepItems = (text) => {
  const items = String(text ?? "").split(/,\s+/);
  return new Handlebars.SafeString(items.map((t, i) => {
    const item = Handlebars.escapeExpression(t + (i < items.length - 1 ? "," : ""));
    return t.trim().split(/\s+/).length <= 3 ? `<span class="kn-hint-item">${item}</span>` : item;
  }).join(" "));
};

/**
 * A text's last `words` words glued with no-break spaces, so a paragraph too long for `text-wrap: balance`
 * (Chrome balances six lines at most) never ends on one or two words alone (user, 2026-12-24). Only the spaces
 * after the text's last HTML tag are touched, so a tag's attributes stay as they are.
 */
export const keepTail = (html, words = 3) => {
  const text = String(html ?? "");
  const cut = text.lastIndexOf(">") + 1;
  let tail = text.slice(cut).trimEnd();
  for (let i = 1; i < words; i++) {
    const at = tail.lastIndexOf(" ");
    if (at <= 0) break;
    tail = `${tail.slice(0, at)}\u00a0${tail.slice(at + 1)}`;
  }
  return text.slice(0, cut) + tail;
};

/**
 * At init: {{knPlural "KEY" count a=b}}, {{knNum value}} and {{knKeepItems text}} for the templates, and the page's
 * language on <html> (Foundry leaves it unset): CSS scopes English-only casing with :lang(en),
 * and the browser hyphenates and reads aloud in the right language.
 */
export const registerI18nHelpers = () => {
  if (!document.documentElement.lang) document.documentElement.lang = game.i18n.lang;
  Handlebars.registerHelper("knPlural", (key, count, options) => P(key, count, options?.hash ?? {}));
  Handlebars.registerHelper("knNum", (n) => num(n));
  Handlebars.registerHelper("knKeepItems", (text) => keepItems(text));
};
