/**
 * Dropped Items (user, 2026-12-20, after Vaults of Varn's dropped-container.js): a knave's Drop puts the item on one
 * world actor, "Dropped Items", an item pile (actor type `pile`) filed in the Party folder, where anyone takes it back.
 *
 * The user's answers: players drop and pick up with no GM online, so everyone owns the pile (default Owner) and a
 * drop is the player's own write, no relay; the item records the active scene when there is one, and drops anyway
 * with none ("No scene"); Delete stays beside Drop on players' rows; the chat line goes to everyone.
 *
 * - The duty GM makes the pile at every login when it is missing (Vaults of Varn's `ensureContainer`), after the
 *   Party folder (`stampParty`). It is found by its flag and type, never by name, so a rename or a second actor
 *   called "Dropped Items" changes nothing; with two, the lowest id.
 * - A drop creates the copy on the pile FIRST and deletes the original only once the copy exists: there is no
 *   cross-document transaction, and a duplicate is a GM's delete where a lost item is gone (Vaults of Varn's order).
 * - Taking moves it the same way back, as a drag between two sheets the user owns does (the actor sheet's
 *   `_onDropItem`). The `dropped` flag comes off when it lands anywhere but a pile (KnaveryItem._preCreate).
 * - Guards, client-side like the other gates: a non-GM may not delete the pile (KnaveryActor._preDelete) or change
 *   it (`stripPileChanges`, from KnaveryActor._preUpdate); its items' sheets are read-only for players
 *   (KnaveryItemSheet). A player still owns the pile's items: a known limit, as in Vaults of Varn.
 */
import { FLAG_SCOPE, SYS_PATH } from "./config.js";
import { isDutyGM } from "./duty.js";
import { F, L } from "./i18n.js";
import { partyCharacters, partyFolder } from "./party.js";
import { isEmptied } from "./treasure.js";

/**
 * A pile's picture: the system's chest, a white glyph on a black square, readable on the parchment sidebar and on a dark
 * map alike (core's icons/svg/chest.svg is white on nothing, lost on parchment: user, 2026-12-21).
 */
export const PILE_IMG = `${SYS_PATH}/icons/chest.svg`;
/** Core's chest, the picture piles had before 2026-12-21; `stampDroppedItems` replaces it. */
const OLD_PILE_IMG = "icons/svg/chest.svg";

/** The pile's flag, on the one world actor that is Dropped Items. */
const PILE_FLAG = "droppedItems";
/** Each dropped item's record: `{ scene, by }`, the active scene's id (or null) and the knave's name. */
export const DROPPED_FLAG = "dropped";
/** What a knave can drop: what Give offers (item-offer.js), never a career. */
const DROPPABLE = ["item", "weapon", "armor", "spellbook", "transport"];

const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));

/** Items this tab is dropping or taking now, by uuid: a second click on the same row waits for nothing and does nothing. */
const moving = new Set();
/** Run `fn` for `item` unless this tab is already moving it; null when it is. */
const once = async (item, fn) => {
  const key = item?.uuid;
  if (!key || moving.has(key)) return null;
  moving.add(key);
  try { return await fn(); } finally { moving.delete(key); }
};

/** An item pile: Dropped Items, or one the GM made by hand. */
export const isPile = (actor) => actor?.type === "pile";

/** Whether `actor` is the world's Dropped Items. */
export const isDroppedItems = (actor) => isPile(actor) && actor.getFlag?.(FLAG_SCOPE, PILE_FLAG) === true;

/** The world's Dropped Items, or null: by its flag and type; with two, the lowest id. */
export const findDroppedItems = () => {
  const piles = game.actors?.filter((a) => isDroppedItems(a)) ?? [];
  return piles.sort((a, b) => a.id.localeCompare(b.id))[0] ?? null;
};

/** Make Dropped Items: Owner for everyone, its token linked, in the Party folder. A GM's or an Assistant's write. */
export const createDroppedItems = async () => Actor.implementation.create({
  name: L("KNAVERY.Dropped.Name"),
  type: "pile",
  img: PILE_IMG,
  folder: partyFolder()?.id ?? null,
  // A new object (CLAUDE.md: on 14.368 to 14.370 core shares one initial ownership object between documents).
  ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
  prototypeToken: { actorLink: true, name: L("KNAVERY.Dropped.Name") },
  flags: { [FLAG_SCOPE]: { [PILE_FLAG]: true } },
}, { knNoLog: true });

/**
 * At the duty GM's login: Dropped Items made when it is missing (run after the Party folder's stamp), and any pile still
 * showing core's white chest given the system's (and its prototype token, while that shows core's chest too).
 */
export const stampDroppedItems = async () => {
  if (!isDutyGM()) return null;
  const old = game.actors?.filter((a) => isPile(a) && a.img === OLD_PILE_IMG) ?? [];
  if (old.length) {
    await Actor.implementation.updateDocuments(old.map((a) => ({
      _id: a.id, img: PILE_IMG,
      ...(a.prototypeToken?.texture?.src === OLD_PILE_IMG ? { "prototypeToken.texture.src": PILE_IMG } : {}),
    })), { knNoLog: true }).catch((err) => console.error("Base Knavery | a pile's picture stayed core's chest", err));
  }
  if (!game.user.can("ACTOR_CREATE") || findDroppedItems()) return null;
  return createDroppedItems();
};

/**
 * Whether this user may drop `item`: an inventory item on an actor they own, never on a pile or in a compendium, and
 * never an emptied stack (review #5: the last lit torch, ×0, landed on the pile as a ×0 row nobody could clear).
 */
export const canDropItem = (item) => {
  const source = item?.parent;
  return source instanceof Actor && !source.pack && !isPile(source) && source.isOwner && DROPPABLE.includes(item.type)
    && !isEmptied(item);
};

/**
 * Who dropped it, as the table may read it (review #5): a character's or a player's NPC's name (a hireling's, a mule's);
 * another NPC's while its token's nameplate shows it to everyone, else "Unknown creature", as an attack card names a
 * target. Its token: an unlinked actor's own, else its tokens on the drop's scene; hidden when every one of them is.
 */
const dropperOf = (source, scene) => {
  const tokens = source.token ? [source.token]
    : (scene?.tokens.filter((t) => t.actorLink && t.actorId === source.id) ?? []);
  const token = tokens.find((t) => !t.hidden) ?? tokens[0] ?? null;
  const hidden = tokens.length > 0 && tokens.every((t) => t.hidden);
  if (source.type === "character" || source.hasPlayerOwner) return { name: source.name, token, hidden };
  const M = CONST.TOKEN_DISPLAY_MODES;
  const look = token ?? source.prototypeToken;
  const open = look?.disposition !== CONST.TOKEN_DISPOSITIONS.SECRET && [M.ALWAYS, M.HOVER].includes(look?.displayName);
  return { name: open ? (token?.name || source.name) : L("KNAVERY.Roll.UnknownTarget"), token, hidden };
};

/**
 * Drop `item` into Dropped Items: the copy first, then the original deleted (no change-log card: the chat line says
 * it), then a line for everyone. The new item, or null when nothing moved.
 */
export const dropItem = (item, options = {}) => once(item, () => dropNow(item, options));

const dropNow = async (item, { pile = null } = {}) => {
  if (isEmptied(item)) {
    ui.notifications.warn("KNAVERY.Notify.EmptyStack", { format: { item: item.name } });
    return null;
  }
  if (!canDropItem(item)) {
    ui.notifications.warn("KNAVERY.Dropped.CannotDrop", { localize: true });
    return null;
  }
  const source = item.parent;
  let box = pile ?? findDroppedItems();
  if (!box) {
    if (!game.user.can("ACTOR_CREATE")) {
      ui.notifications.error("KNAVERY.Dropped.Missing", { localize: true });
      return null;
    }
    try { box = await createDroppedItems(); } catch (err) {
      console.error("Base Knavery | making Dropped Items failed", err);
      ui.notifications.error("KNAVERY.Dropped.Failed", { format: { item: item.name } });
      return null;
    }
  }
  const scene = game.scenes?.active ?? null;
  const dropper = dropperOf(source, scene);
  const data = item.toObject();
  delete data._id;
  data.system = { ...(data.system ?? {}), equipped: false };
  data.flags = data.flags ?? {};
  data.flags[FLAG_SCOPE] = { ...(data.flags[FLAG_SCOPE] ?? {}), [DROPPED_FLAG]: { scene: scene?.id ?? null, by: dropper.name } };
  let created = null;
  try { created = (await box.createEmbeddedDocuments("Item", [data]))?.[0] ?? null; } catch (err) {
    console.error("Base Knavery | a drop failed", err);
  }
  if (!created) {
    ui.notifications.error("KNAVERY.Dropped.Failed", { format: { item: item.name } });
    return null;
  }
  try {
    // Gone already (another tab or user moved it meanwhile): the copy stays, as a drag's would.
    if (source.items.has(item.id)) await item.delete({ knNoLog: true });
  } catch (err) {
    console.error("Base Knavery | a dropped item stayed on its actor", err);
  }
  // Still there (the delete threw, or another module's hook refused it): two now, and no chat line.
  if (source.items.has(item.id)) {
    ui.notifications.error("KNAVERY.Dropped.TwoNow", { format: { item: item.name, actor: source.name } });
    return created;
  }
  // The scene as the players' navigation names it; a hidden token's drop (a GM's monster) tells only the GMs.
  const sceneName = scene ? (scene.navName || scene.name) : "";
  const content = scene
    ? F("KNAVERY.Dropped.ChatIn", { knave: `<b>${esc(dropper.name)}</b>`, item: `<b>${esc(item.name)}</b>`, scene: `<b>${esc(sceneName)}</b>` })
    : F("KNAVERY.Dropped.Chat", { knave: `<b>${esc(dropper.name)}</b>`, item: `<b>${esc(item.name)}</b>` });
  const hidden = dropper.hidden;
  await ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ actor: source, token: dropper.token ?? undefined, alias: dropper.name }),
    content: `<p class="kn-dropped-line"><i class="fas fa-arrow-down-to-bracket"></i> ${content}</p>`,
    flags: { [FLAG_SCOPE]: { droppedLine: true } },
    ...(hidden ? { whisper: ChatMessage.implementation.getWhisperRecipients("GM").map((u) => u.id) } : {}),
  }, hidden ? {} : { messageMode: "public" });
  return created;
};

/**
 * Who may take an item from a pile, for this user: the characters and NPCs they own by name (characters first, their
 * assigned character at the top); for a GM, the Party folder's characters.
 */
export const takersFor = (user = game.user) => {
  const OWNER = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  const list = user.isGM ? partyCharacters()
    : game.actors.filter((a) => (a.type === "character" || a.type === "npc") && (a.ownership?.[user.id] ?? 0) >= OWNER);
  const mine = user.character?.id;
  return list.sort((a, b) => (b.id === mine) - (a.id === mine)
    || (a.type === b.type ? 0 : a.type === "character" ? -1 : 1) || a.name.localeCompare(b.name, game.i18n.lang));
};

/** Move `item` off its pile onto `target`: created there first, then deleted here. The new item, or null. */
export const moveFromPile = (item, target) => once(item, () => moveNow(item, target));

const moveNow = async (item, target) => {
  const pile = item?.parent;
  if (!isPile(pile) || !pile.isOwner || !target?.isOwner || isPile(target)) return null;
  // Read again: the chooser may have stayed open while someone else took it (a deleted item keeps its parent).
  const current = pile.items.get(item.id);
  if (!current) return null;
  const data = current.toObject();
  delete data._id;
  const created = (await target.createEmbeddedDocuments("Item", [data]))?.[0] ?? null;
  if (!created) return null;
  try {
    if (pile.items.has(current.id)) await current.delete();
  } catch (err) {
    console.error("Base Knavery | a taken item stayed on its pile", err);
  }
  if (pile.items.has(current.id)) ui.notifications.error("KNAVERY.Dropped.TwoNow", { format: { item: current.name, actor: pile.name } });
  return created;
};

/** Take: straight onto the user's one taker, else onto the one they choose. The new item, or null. */
export const takeItem = (item) => once(item, () => takeNow(item));

const takeNow = async (item) => {
  const takers = takersFor();
  if (!takers.length) {
    ui.notifications.warn("KNAVERY.Dropped.NoTaker", { localize: true });
    return null;
  }
  let target = takers[0];
  if (takers.length > 1) {
    const idp = foundry.utils.randomID();
    const options = takers.map((a, i) => `<option value="${a.id}"${i ? "" : " selected"}>${esc(a.name)}</option>`).join("");
    const picked = await foundry.applications.api.DialogV2.wait({
      classes: ["knavery", "kn-take-ask"],
      window: { title: F("KNAVERY.Dropped.TakeTitle", { item: item.name }), icon: "fas fa-arrow-up-from-bracket" },
      position: { width: 340 },
      content: `<div class="form-group"><label for="${idp}-who">${esc(L("KNAVERY.Dropped.TakeWho"))}</label>`
        + `<select id="${idp}-who" name="who">${options}</select></div>`,
      buttons: [
        { action: "take", label: "KNAVERY.Dropped.Take", icon: "fas fa-arrow-up-from-bracket", default: true,
          callback: (_event, button) => button.form?.elements?.who?.value ?? null },
        { action: "cancel", label: "Cancel", icon: "fas fa-xmark", callback: () => null },
      ],
      rejectClose: false,
    });
    target = takers.find((a) => a.id === picked) ?? null;
    if (!target) return null;
  }
  return moveNow(item, target);
};

/**
 * A non-GM's update to Dropped Items itself (its name, picture, flags, ownership) is dropped whole: the pile is
 * everyone's to fill and empty, not to rename or unflag. Whether anything was dropped. Client-side, as edit-gates.js.
 */
export const stripPileChanges = (actor, changed, user = game.user) => {
  if (user.isGM || !isDroppedItems(actor)) return false;
  const keys = Object.keys(changed).filter((k) => k !== "_id");
  for (const k of keys) delete changed[k];
  return keys.length > 0;
};
