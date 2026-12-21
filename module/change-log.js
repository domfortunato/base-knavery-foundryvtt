/**
 * The manual-change log: a whispered card listing what a player (or the GM)
 * changed on a sheet by hand, so nobody has to wonder where 400 coins came from.
 *
 * "Manual" means an update made without the option `knNoLog`. Generation,
 * damage, level-up, the marketplace and item offers pass it (or pass
 * `knLogAction` to name themselves on the card instead of staying silent).
 * Gated by the `change-log` world setting.
 */
import { ABILITIES, FLAG_SCOPE } from "./config.js";
import { TAB_ID } from "./duty.js";
import { setting } from "./rules.js";
import { esc, L } from "./i18n.js";

/**
 * The tab that makes a change posts its card. Every tab of a user sees that user's `userId` as its own, so
 * the operation carries the tab it came from (`knaveryTab`; options reach every client with the change).
 * An operation without the mark is taken as this tab's, as before.
 */
export const registerChangeLogTab = () => {
  const mark = (options) => { if (options && typeof options === "object") options.knaveryTab = TAB_ID; };
  Hooks.on("preUpdateActor", (_doc, _changes, options) => mark(options));
  Hooks.on("preCreateItem", (_doc, _data, options) => mark(options));
  Hooks.on("preUpdateItem", (_doc, _changes, options) => mark(options));
  Hooks.on("preDeleteItem", (_doc, options) => mark(options));
};
export const fromThisTab = (options, userId) => userId === game.user.id && (options.knaveryTab ?? TAB_ID) === TAB_ID;

/** Tracked scalar fields: source path -> label thunk. */
export const AUDIT_LABELS = {
  "name": () => L("KNAVERY.Name"),
  "system.hp.value": () => L("KNAVERY.HP"),
  "system.hp.max": () => game.i18n.format("KNAVERY.ChangeLog.MaxOf", { label: L("KNAVERY.HP") }),
  "system.coins": () => L("KNAVERY.Coins"),
  "system.xp": () => L("KNAVERY.XP"),
  "system.level": () => L("KNAVERY.Level"),
  "system.wounds": () => L("KNAVERY.Wounds"),
  "system.acOverride": () => L("KNAVERY.AC"),
  "system.pronouns": () => L("KNAVERY.Pronouns"),
};
for (const k of ABILITIES) AUDIT_LABELS[`system.abilities.${k}.value`] = () => L(`KNAVERY.Ability.${k}`);

/** Named actions a button may stamp on its card. */
const AUDIT_ACTIONS = new Set(["KNAVERY.Rest", "KNAVERY.LevelUp", "KNAVERY.HealWound"]);
const MAX_LINES = 200;

const value = (v) => {
  if (v === "" || v === undefined || v === null) return "—";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "—";
  return typeof v === "string" ? v : "—";
};

const line = (e) => {
  if (!e || typeof e !== "object") return null;
  const name = typeof e.name === "string" ? e.name : "";
  switch (e.k) {
    case "field":
      if (typeof e.p !== "string" || !Object.hasOwn(AUDIT_LABELS, e.p)) return null;
      return game.i18n.format("KNAVERY.ChangeLog.Field",
        { label: AUDIT_LABELS[e.p](), from: value(e.from), to: value(e.to) });
    case "item":
      if (!name) return null;
      return game.i18n.format(e.added === true ? "KNAVERY.ChangeLog.ItemAdded" : "KNAVERY.ChangeLog.ItemRemoved", { name });
    case "qty":
      if (!name) return null;
      return game.i18n.format("KNAVERY.ChangeLog.Field", { label: name, from: value(Number(e.from)), to: value(Number(e.to)) });
    case "equip":
      if (!name) return null;
      return game.i18n.format(e.on === true ? "KNAVERY.ChangeLog.Equipped" : "KNAVERY.ChangeLog.Unequipped", { name });
    // A relic's blessing switched on or off by hand (relics.js, 1.0.0).
    case "bless":
      if (!name) return null;
      return game.i18n.format(e.on === true ? "KNAVERY.ChangeLog.BlessingOn" : "KNAVERY.ChangeLog.BlessingOff", { name });
    default:
      return null;
  }
};

export const changeLogBody = ({ user, action, entries }) => {
  const who = game.users.get(String(user ?? ""))?.name ?? String(user ?? "");
  const actionKey = AUDIT_ACTIONS.has(action) ? action : null;
  const lines = (Array.isArray(entries) ? entries.slice(0, MAX_LINES) : []).map(line).filter(Boolean);
  return `<div class="change-log">`
    + `<p class="change-log-user">${esc(game.i18n.format("KNAVERY.ChangeLog.By", { user: who }))}</p>`
    + (actionKey ? `<p class="change-log-action">${esc(L(actionKey))}</p>` : "")
    + `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></div>`;
};

// Knave's own actors only. A module's actor type (a Penny Dreadful PC, say) is built with KnaveryActor too, and a
// rename of one posted a card here, one the module's own chat clean-up never removes.
const logged = (actor) => setting("change-log", false) && (actor?.type === "character" || actor?.type === "npc");

/** Snapshot the audited fields that an update is about to touch. */
export const stashAudit = (actor, changed) => {
  if (!logged(actor)) return null;
  const flat = foundry.utils.flattenObject(changed);
  const src = actor.toObject();
  const audit = {};
  for (const p of Object.keys(AUDIT_LABELS)) {
    if (p in flat) audit[p] = foundry.utils.getProperty(src, p) ?? null;
  }
  return Object.keys(audit).length ? audit : null;
};

const post = (actor, entries, userId, action = null) => {
  const speaker = actor.token
    ? ChatMessage.getSpeaker({ token: actor.token })
    : ChatMessage.getSpeaker({ actor });
  // To the actor's owners and the GMs, never its observers (user, 2026-12-13, review #4): every new character is
  // Observer for everyone, and its gear and coins are not the table's business.
  const whisper = game.users.filter((u) => u.isGM || actor.testUserPermission(u, "OWNER")).map((u) => u.id);
  const data = { user: userId, action, entries };
  return ChatMessage.create({
    speaker, content: changeLogBody(data), whisper,
    flags: { [FLAG_SCOPE]: { changeLog: data } },
  });
};

/** After an actor update: diff against the stash and post. */
export const postActorChanges = (actor, before, options, userId) => {
  if (!before || !fromThisTab(options, userId) || options.knNoLog || !logged(actor)) return;
  const src = actor.toObject();
  const entries = [];
  for (const p of Object.keys(before)) {
    const now = foundry.utils.getProperty(src, p) ?? null;
    if (now !== before[p]) entries.push({ k: "field", p, from: before[p], to: now });
  }
  if (entries.length) post(actor, entries, userId, options.knLogAction ?? null);
};

/** After items were created or deleted on an actor. */
export const postItemChanges = (actor, added, documents, options, userId) => {
  if (!fromThisTab(options, userId) || options.knNoLog || !logged(actor)) return;
  const entries = documents.map((d) => ({ k: "item", added, name: d.name }));
  if (entries.length) post(actor, entries, userId);
};

/** Before embedded item updates: remember quantity, equip and blessing state. */
export const stashItemAudit = (actor, changes, options) => {
  if (!logged(actor)) return;
  for (const change of changes) {
    const item = actor.items.get(change._id);
    if (!item) continue;
    const flat = foundry.utils.flattenObject(change);
    const audit = {};
    if ("system.quantity" in flat) audit.quantity = item._source.system.quantity ?? 1;
    if ("system.equipped" in flat) audit.equipped = item._source.system.equipped === true;
    if ("system.blessingActive" in flat) audit.blessed = item._source.system.blessingActive === true;
    if (Object.keys(audit).length) ((options.knavery ??= {})[change._id] ??= {}).itemAudit = audit;
  }
};

/** After embedded item updates. */
export const postItemUpdates = (actor, documents, options, userId) => {
  if (!fromThisTab(options, userId) || options.knNoLog || !logged(actor)) return;
  const entries = [];
  for (const d of documents) {
    const before = options.knavery?.[d.id]?.itemAudit;
    if (!before) continue;
    if (before.quantity !== undefined && d._source.system.quantity !== before.quantity) {
      entries.push({ k: "qty", name: d.name, from: before.quantity, to: d._source.system.quantity });
    }
    if (before.equipped !== undefined && d._source.system.equipped !== before.equipped) {
      entries.push({ k: "equip", name: d.name, on: d._source.system.equipped === true });
    }
    if (before.blessed !== undefined && (d._source.system.blessingActive === true) !== before.blessed) {
      entries.push({ k: "bless", name: d.name, on: d._source.system.blessingActive === true });
    }
  }
  if (entries.length) post(actor, entries, userId);
};

/** Rebuild the card from its flag, so crafted HTML in content never renders. */
export const rebuildChangeLogCard = (message, html) => {
  const data = message?.getFlag?.(FLAG_SCOPE, "changeLog");
  if (!data || typeof data !== "object" || !Array.isArray(data.entries)) return;
  const body = html.querySelector(".message-content");
  if (body?.querySelector(".change-log")) body.innerHTML = changeLogBody(data);
};
