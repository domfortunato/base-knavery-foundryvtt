/**
 * Animals and vehicles that carry gear (1.0.0, issue #2; user rulings 2026-12-12), Air Bladder's way: a transport
 * item with a Capacity (a mule, a horse, a cart, a wagon, a boat) becomes an NPC of its own, role "transport" (shown
 * as "Animal or vehicle"), whose Inventory page holds that many slots. Its load is its own and never counts against
 * the knave. Animals with no capacity (a dog, a goat) stay lines on the sheet.
 *
 * One path makes them. The marketplace buys as it always has (coins first, then the row lands on the knave); the
 * buyer's client then asks the duty GM to lead the row out (socket action `leadOutTransport`, the row's uuid and
 * nothing else, so no price can be forged). A row already on a character's sheet, or one that landed while no Game
 * Master was online, has a Lead out control that sends the same request. On the duty GM's client the request is
 * checked against the SENDER (they must own the row's character, the row must be a transport with capacity), then the
 * NPC is made: a fresh ownership object (Observer for all, Owner for each player who owns the knave), a linked
 * Friendly token with the item's art, HP 0/0 for the GM to set (the price lists give none), capacity,
 * crew and speed from the item, `employer` naming the knave it belongs to, filed in the Party folder (else the
 * knave's). Then the row goes, or one of a stack.
 *
 * Whom it belongs to is the GM's to change (edit-gates.js refuses a player's write to an NPC's employer); when a GM
 * changes it, the duty GM rewrites the ownership to match the new knave's players. Its slots, crew, speed and role are
 * the GM's too (user ruling 2026-12-13): edit-gates.js drops a player's write to them, and the sheet disables them.
 * Loading past capacity is allowed (ruling 2): the count turns red and the GM rules.
 *
 * What packed gear counts for (ruling 4): the knave's Inventory page lists the animals and vehicles that belong to it
 * ("With you: Mule 12/50", `withYou`), each opening its sheet; a rest with no ration in the knave's own pack eats one
 * packed on an animal or vehicle of the knave's that the resting user owns (KnaveryActor.rest); treasure on any NPC
 * in the Party folder counts when the party brings loot back (gm-dashboard.js, the XP page). Arrows on it are never
 * shot (ammo.js reads the knave's own pack) and a relic loaded onto it arrives switched off (KnaveryItem._preCreate).
 *
 * Let it go (user, 2026-12-13): one that was sold, died or was left behind leaves the world from its sheet. Its owners
 * may, once it carries nothing; the GM may at any time, its load going with it. Players cannot delete actors, so a
 * player's request goes to the duty GM (socket action `letGoTransport`, the actor's uuid only), who checks the SENDER
 * again. Its tokens leave every scene with it, and the GMs and its owners are whispered a line spoken by its knave, so
 * the GM can settle any coins (the builder's detail).
 */
import { AC_BASE } from "./config.js";
import { emit, onSocket } from "./socket.js";
import { isDutyGM, whenDutyGM } from "./duty.js";
import { partyFolder } from "./party.js";
import { F, P, esc, num } from "./i18n.js";

/** An animal or vehicle that carries slots: a transport item with a capacity above 0. */
export const isCarrier = (item) => item?.type === "transport" && (Number(item.system?.capacity) || 0) > 0;

/** An NPC that is an animal or vehicle (role "transport"). */
export const isTransport = (actor) => actor?.type === "npc" && actor.system?.role === "transport";

/** The animals and vehicles that belong to a knave (their Belongs to names it), by name. */
export const carriersOf = (knave) => {
  if (knave?.type !== "character" || !knave.id || !game.actors) return [];
  return game.actors.filter((a) => isTransport(a) && a.system.employer === knave.id)
    .sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
};

/**
 * The knave's Inventory "With you:" line: each animal or vehicle that belongs to it and that this user can see, with
 * its slots used / what it carries, red when loaded past them. A user who may see no more than its name (Limited)
 * gets the name alone, as its sheet would show them. Empty when there is none.
 * @returns {{id: string, label: string, over: boolean}[]}
 */
export const withYou = (knave) => carriersOf(knave).filter((a) => a.visible).map((a) => {
  if (!a.testUserPermission(game.user, "OBSERVER")) return { id: a.id, label: a.name, over: false };
  const used = a.calcSlotsUsed();
  const max = a.system.slotsMax ?? 0;
  return { id: a.id, label: F("KNAVERY.Transport.WithYouEntry", { name: a.name, used: num(used), max: num(max) }), over: used > max };
});

/**
 * The ownership an animal or vehicle wears: everyone reads it (Observer), each player who owns the knave owns it.
 * Always a new object: on 14.368 to 14.370 a document's ownership object can be shared (CLAUDE.md).
 */
export const ownershipFor = (knave) => {
  const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  const shape = { default: OBSERVER };
  if (knave) for (const u of game.users) if (!u.isGM && knave.testUserPermission(u, "OWNER")) shape[u.id] = OWNER;
  return shape;
};

const sameOwnership = (a = {}, b = {}) => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
};

/**
 * The NPC an animal or vehicle item becomes, a lead-out's and Create NPC's (user, 2026-12-13): HP 0/0 for the GM to
 * set, capacity, crew and speed from the item, a linked Friendly token with the item's art, filed in the Party folder
 * (else the knave's), belonging to `knave` (or to no one yet), whose players own it while everyone else observes it.
 * @param {Item|object} item  a transport item, or its data
 * @param {Actor|null} knave
 * @param {string} [name]     blank for the item's own name
 */
export const transportActorData = (item, knave = null, name = "") => {
  const s = item.system ?? {};
  const whole = (n) => Math.max(0, Math.floor(Number(n) || 0));
  const called = name || item.name;
  return {
    name: called,
    type: "npc",
    img: item.img,
    folder: partyFolder()?.id ?? knave?.folder?.id ?? null,
    ownership: ownershipFor(knave),
    prototypeToken: {
      name: called, actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY, texture: { src: item.img },
    },
    system: {
      role: "transport", level: 0, hp: { value: 0, max: 0 }, armorClass: AC_BASE,
      capacity: whole(s.capacity), crew: whole(s.crew), speed: String(s.speed ?? ""),
      employer: knave?.id ?? "", description: s.description ?? "",
    },
  };
};

/** Rows asked for from this tab: the new sheet opens here once it is made. */
const requested = new Set();
/** Rows being led out on this (the duty GM's) client: a double send makes one animal. */
const inFlight = new Set();

/**
 * The duty GM's side: lead the row at `itemUuid` out for `senderId`. Refuses (null) unless the row is a transport
 * with capacity on a world character the sender owns.
 * @returns {Promise<Actor|null>}
 */
const leadOut = async (itemUuid, senderId) => {
  if (typeof itemUuid !== "string" || !itemUuid || itemUuid.length > 200 || inFlight.has(itemUuid)) return null;
  let item = null;
  // A forged or malformed uuid is refused quietly, as any other refusal.
  try { item = fromUuidSync(itemUuid, { strict: false }); } catch { return null; }
  inFlight.add(itemUuid);
  try {
    const knave = item?.parent;
    if (!(item instanceof Item) || !isCarrier(item)) return null;
    if (!(knave instanceof Actor) || knave.type !== "character" || knave.pack || knave.isToken) return null;
    const sender = game.users.get(senderId);
    if (!sender || !knave.testUserPermission(sender, "OWNER")) return null;
    const actor = await Actor.implementation.create(transportActorData(item, knave), { knNoLog: true, knLeadOut: itemUuid });
    if (!actor) return null;
    // One animal a lead-out: a stack of two mules keeps the second on the sheet, with its own Lead out.
    const q = item.system.quantity ?? 1;
    if (q > 1) await item.update({ "system.quantity": q - 1 }, { knNoLog: true });
    else await item.delete({ knNoLog: true });
    return actor;
  } catch (err) {
    console.error("Base Knavery | leading an animal or vehicle out failed", err);
    return null;
  } finally {
    inFlight.delete(itemUuid);
  }
};

/**
 * Ask for a row on a character's sheet to be led out to its own sheet: the marketplace after a purchase, and the
 * row's Lead out control. The duty GM's own tab leads it out at once; any other tab sends the request. With no GM
 * online the row stays, and the user is told.
 * @param {Item} item
 * @returns {Promise<boolean>} whether the request was made
 */
export const requestLeadOut = async (item) => {
  if (!isCarrier(item) || item.parent?.type !== "character" || !item.isOwner) return false;
  const uuid = item.uuid;
  if (isDutyGM()) {
    // A second click while the first is under way changes nothing (and leaves the first one's sheet to open).
    if (requested.has(uuid) || inFlight.has(uuid)) return false;
    requested.add(uuid);
    try { return !!(await leadOut(uuid, game.user.id)); } finally { requested.delete(uuid); }
  }
  if (!game.users.activeGM) {
    ui.notifications.warn("KNAVERY.Transport.NoGm", { format: { name: item.name } });
    return false;
  }
  requested.add(uuid);
  // A request the duty GM refuses (or that is lost) is forgotten after a minute.
  setTimeout(() => requested.delete(uuid), 60000);
  emit("leadOutTransport", { itemUuid: uuid });
  return true;
};

/**
 * Who may let an animal or vehicle go: a world one (not a compendium's or a token's own copy), by its owners or a GM.
 * Whether it still carries anything is checked apart: a player may not then, a GM may.
 */
export const mayLetGo = (actor, user = game.user) => isTransport(actor) && !actor.pack && !actor.isToken
  && !!user && (user.isGM || actor.testUserPermission(user, "OWNER"));

/** Animals and vehicles this tab asked to let go: it says so once one is gone. */
const lettingGo = new Set();
/** Ones being let go on this client: a double send deletes once. */
const goingNow = new Set();

/**
 * A GM's side of letting go (the duty GM's for a player's request, any GM's own): refuses (false) unless the sender may
 * and, for a player, it carries nothing. Its tokens go from every scene, then the actor, then the whispered line.
 * @returns {Promise<boolean>}
 */
const letGo = async (actorUuid, senderId) => {
  if (typeof actorUuid !== "string" || !actorUuid || actorUuid.length > 200 || goingNow.has(actorUuid)) return false;
  let actor = null;
  try { actor = fromUuidSync(actorUuid, { strict: false }); } catch { return false; }
  const sender = game.users.get(senderId);
  if (!(actor instanceof Actor) || !mayLetGo(actor, sender)) return false;
  if (!sender.isGM && actor.items.size) return false;
  goingNow.add(actorUuid);
  try {
    const name = actor.name;
    const knave = game.actors.get(actor.system.employer);
    // Who hears of it, read before it goes: the GMs and its owners.
    const whisper = game.users.filter((u) => u.isGM || actor.testUserPermission(u, "OWNER")).map((u) => u.id);
    for (const scene of game.scenes) {
      const ids = scene.tokens.filter((t) => t.actorId === actor.id).map((t) => t.id);
      if (ids.length) await scene.deleteEmbeddedDocuments("Token", ids, { knNoLog: true });
    }
    await actor.delete({ knNoLog: true, knLetGo: actorUuid });
    const said = F("KNAVERY.Transport.LetGoNote", { name, user: sender.name });
    await ChatMessage.create({
      speaker: knave?.type === "character" ? ChatMessage.getSpeaker({ actor: knave }) : { alias: sender.name },
      content: `<p class="knavery-market-note"><i class="fas fa-person-walking-arrow-right"></i> ${esc(said)}</p>`,
      whisper,
    });
    return true;
  } catch (err) {
    console.error("Base Knavery | letting an animal or vehicle go failed", err);
    return false;
  } finally {
    goingNow.delete(actorUuid);
  }
};

/**
 * Let an animal or vehicle go, from its sheet: a player's only once it carries nothing (else a warning), after a yes.
 * A GM's own goes at once; a player's goes to the duty GM. With no GM online nothing happens, and the user is told.
 * @param {Actor} actor
 * @returns {Promise<boolean>} whether it went (a GM's) or was asked for (a player's)
 */
export const requestLetGo = async (actor) => {
  if (!mayLetGo(actor)) return false;
  const loaded = () => !game.user.isGM && actor.items.size > 0;
  if (loaded()) {
    ui.notifications.warn("KNAVERY.Transport.LetGoLoaded", { format: { name: actor.name } });
    return false;
  }
  const knave = game.actors.get(actor.system.employer);
  const ask = [knave?.type === "character"
    ? F("KNAVERY.Transport.LetGoAsk", { name: actor.name, knave: knave.name })
    : F("KNAVERY.Transport.LetGoAskNoKnave", { name: actor.name })];
  if (actor.items.size) ask.push(P("KNAVERY.Transport.LetGoLoadGoes", actor.items.size));
  const yes = await foundry.applications.api.DialogV2.confirm({
    window: { title: F("KNAVERY.Transport.LetGoTitle", { name: actor.name }) },
    classes: ["knavery", "knavery-let-go"],
    content: ask.map((t) => `<p>${esc(t)}</p>`).join(""),
    rejectClose: false,
  });
  if (!yes) return false;
  // Loaded while the question was open: still refused.
  if (loaded()) {
    ui.notifications.warn("KNAVERY.Transport.LetGoLoaded", { format: { name: actor.name } });
    return false;
  }
  const uuid = actor.uuid;
  if (game.user.isGM) {
    const name = actor.name;
    const gone = await letGo(uuid, game.user.id);
    if (gone) ui.notifications.info("KNAVERY.Transport.LetGoDone", { format: { name } });
    return gone;
  }
  if (!game.users.activeGM) {
    ui.notifications.warn("KNAVERY.Transport.NoGmLetGo", { format: { name: actor.name } });
    return false;
  }
  lettingGo.add(uuid);
  // A request the duty GM refuses (or that is lost) is forgotten after a minute.
  setTimeout(() => lettingGo.delete(uuid), 60000);
  emit("letGoTransport", { actorUuid: uuid });
  return true;
};

/** The duty GM: a GM changed whom an animal or vehicle belongs to, so its owners follow that knave's players. */
const followBelongsTo = async (actor) => {
  const knave = game.actors.get(actor.system.employer);
  const shape = ownershipFor(knave?.type === "character" ? knave : null);
  if (sameOwnership(actor._source.ownership, shape)) return;
  // A replacement, not a merge: the old knave's players are taken off.
  await actor.update({ ownership: foundry.data.operators.ForcedReplacement.create(shape) }, { knNoLog: true });
};

/** Knaves whose open sheets redraw at the next quiet moment, so their "With you:" line keeps up. */
const redrawing = new Set();
const redrawSoon = foundry.utils.debounce(() => {
  // Not forced: only a sheet already open redraws.
  for (const id of redrawing) game.actors?.get(id)?.render(false);
  redrawing.clear();
}, 100);
const redrawKnave = (id) => {
  if (!id) return;
  redrawing.add(id);
  redrawSoon();
};

/**
 * Each client: a knave's open sheet follows its animals and vehicles (their load, name, capacity and who may see them),
 * and every open character sheet when one changes hands or roles, since the knave it left is not known any more.
 */
const followLoads = () => {
  const onLoad = (item) => { if (isTransport(item?.parent)) redrawKnave(item.parent.system.employer); };
  for (const hook of ["createItem", "updateItem", "deleteItem"]) Hooks.on(hook, onLoad);
  const onCarrier = (actor) => { if (isTransport(actor)) redrawKnave(actor.system.employer); };
  Hooks.on("createActor", onCarrier);
  Hooks.on("deleteActor", onCarrier);
  Hooks.on("updateActor", (actor, changed) => {
    // Only an animal or vehicle, or an NPC changing its role to or from one, can change a "With you:" line.
    if (actor.type !== "npc" || (!isTransport(actor) && !foundry.utils.hasProperty(changed, "system.role"))) return;
    const moved = foundry.utils.hasProperty(changed, "system.employer") || foundry.utils.hasProperty(changed, "system.role")
      || "ownership" in changed;
    if (!moved) return onCarrier(actor);
    for (const app of foundry.applications.instances.values()) {
      if (app.document?.documentName === "Actor" && app.document.type === "character") redrawKnave(app.document.id);
    }
  });
};

/**
 * At init: the requests' handlers (lead out, let go), the owners following Belongs to and the knave's owners, the new sheet opened for its asker, and the knaves'
 * "With you:" lines kept up.
 */
export const registerTransport = () => {
  followLoads();
  onSocket("leadOutTransport", async (msg, senderId) => {
    if (!(await whenDutyGM())) return;
    await leadOut(msg?.itemUuid, senderId);
  });
  onSocket("letGoTransport", async (msg, senderId) => {
    if (!(await whenDutyGM())) return;
    await letGo(msg?.actorUuid, senderId);
  });
  // The asking tab hears that it is gone.
  Hooks.on("deleteActor", (actor, options) => {
    if (!options?.knLetGo || !lettingGo.delete(options.knLetGo)) return;
    ui.notifications.info("KNAVERY.Transport.LetGoDone", { format: { name: actor.name } });
  });
  Hooks.on("updateActor", (actor, changed, _options, userId) => {
    if (!foundry.utils.hasProperty(changed, "system.employer") || !isTransport(actor)) return;
    if (!game.users.get(userId)?.isGM || !isDutyGM()) return;
    followBelongsTo(actor).catch((err) => console.error("Base Knavery | updating an animal's owners failed", err));
  });
  // A knave's owners change: its animals' owners follow (review #4), on the duty GM's tab, which sees every actor.
  Hooks.on("updateActor", (actor, changed) => {
    if (actor.type !== "character" || !("ownership" in changed) || !isDutyGM()) return;
    for (const carrier of carriersOf(actor)) {
      followBelongsTo(carrier).catch((err) => console.error("Base Knavery | updating an animal's owners failed", err));
    }
  });
  Hooks.on("createActor", (actor, options) => {
    if (!options?.knLeadOut || !requested.delete(options.knLeadOut)) return;
    ui.notifications.info("KNAVERY.Transport.LedOut", { format: { name: actor.name } });
    if (!actor.isOwner) return;
    // On its Inventory page, where its load goes.
    actor.sheet.tabGroups.primary = "inventory";
    actor.sheet.render({ force: true });
  });
};
