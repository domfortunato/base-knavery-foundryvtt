/**
 * The Create NPC window (GM only, user ruling 2026-11-14): a monster from the
 * bestiary, a person met on the road, or a hireling, mercenary or expert.
 *
 * Numbers are the book's mechanics:
 *   monsters (p67)   HP = level × 4, or level d8s
 *   hirelings (p59)  hireling 300c: AC 11, HP 3, LVL 1, punch d2, morale 4
 *                    mercenary 600c: AC 15, HP 3, LVL 1, weapon d6, morale 8
 *                    expert 600c / 1200c / 2400c: AC 11, HP 3, LVL 1, punch d2, morale 7
 *                    all with 10 item slots
 * The hirelings' lines are config.js HIRELINGS. A person takes the hireling's line (AC 11, HP 3,
 * LVL 1) with the default morale (config.js NPC_PERSON).
 * On Knave 1e's price list (rule `price-list`) the hirelings are 1e's henchmen (p3), with daily
 * wages in copper on the line of the 2e hireling nearest each (config.js HENCHMEN_1E).
 * An animal or vehicle (user, 2026-12-13) is the sheet a purchase leads out (transport.js), made from
 * the price list's transport item with slots, or the GM's own, for the knave it belongs to; no coins.
 * The window comes in two steps (user, 2026-12-13): the five kinds first, then that kind's options with the party
 * member it is assigned to (every kind, user's answer); an assigned NPC is filed in the Party folder (user's answer).
 */
import { GEAR_1E_PACK, HENCHMEN_1E, HIRELINGS, MONSTER_PACK, NPC_PERSON, SYS_PATH } from "./config.js";
import { usesPrices1e } from "./rules.js";
import { randomPortraitPair, setActorArt } from "./art.js";
import { rollFullName, rollTraits } from "./character-generator.js";
import { isCarrier, transportActorData } from "./transport.js";
import { partyCharacters, partyFolder } from "./party.js";
import { esc, F, L, P } from "./i18n.js";

export { MONSTER_PACK };
const GEAR_2E_PACK = "base-knavery.gear";

/**
 * The animals and vehicles Create NPC offers: the GM's own transport items with slots (the Items sidebar), then the
 * world's price list's, by name. [{uuid, name, capacity, label}]
 */
export const carrierChoices = async () => {
  const row = (uuid, name, capacity) => ({
    uuid, name, capacity, label: F("KNAVERY.Npc.CarrierOption", { name, carries: P("KNAVERY.Market.Carries", capacity) }),
  });
  const byName = (a, b) => a.name.localeCompare(b.name, game.i18n.lang);
  const own = game.items.filter(isCarrier).map((i) => row(i.uuid, i.name, Number(i.system.capacity))).sort(byName);
  const pack = game.packs.get(usesPrices1e() ? GEAR_1E_PACK : GEAR_2E_PACK);
  const index = pack ? await pack.getIndex({ fields: ["system.capacity"] }) : [];
  const listed = [...index].filter((e) => isCarrier(e)).map((e) => row(e.uuid, e.name, Number(e.system.capacity))).sort(byName);
  return [...own, ...listed];
};

/** The hirelings Create NPC offers: {key: {line, wage, period, label}}. */
export const hirelingChoices = () => (usesPrices1e()
  ? Object.fromEntries(Object.entries(HENCHMEN_1E).map(([key, h]) => [key, {
    ...HIRELINGS[h.line], wage: h.wage, period: "day", label: `KNAVERY.Npc.Henchman.${key}`,
  }]))
  : Object.fromEntries(Object.entries(HIRELINGS).map(([key, h]) => [key, { ...h, period: "month", label: `KNAVERY.Npc.Hireling.${key}` }])));

const WEAPONS = {
  // A punch is a natural attack: a natural 1 never breaks it (natural.js).
  punch: () => ({ name: L("KNAVERY.Npc.Punch"), type: "weapon", img: `${SYS_PATH}/icons/weapons.svg`, system: { damage: "d2", attackType: "melee", slots: 0, equipped: true, natural: true } }),
  weapon: () => ({ name: L("KNAVERY.Npc.Weapon"), type: "weapon", img: `${SYS_PATH}/icons/weapons.svg`, system: { damage: "d6", attackType: "melee", slots: 1, equipped: true } }),
};

/** Max HP for a monster of `level`: rolled level d8s, or level × 4. */
export const monsterHp = async (level, how = "roll") => {
  const lvl = Math.max(0, Number(level) || 0);
  if (how === "average" || lvl === 0) return { max: Math.max(1, lvl * 4), roll: null };
  const roll = await new Roll(`${lvl}d8`).evaluate();
  return { max: Math.max(1, roll.total), roll };
};

/**
 * A random name, its traits and a portrait, onto a fresh person or hireling. Generation: the rename
 * passes `knNoLog`, so it posts no change-log card (change-log.js); the portrait's fields are not logged.
 */
const dressPerson = async (actor, name) => {
  const rolled = name || (await rollFullName()) || actor.name;
  const traits = await rollTraits();
  await actor.update({ name: rolled, "prototypeToken.name": rolled, ...(Object.keys(traits).length ? { "system.traits": traits } : {}) }, { knNoLog: true });
  const art = await randomPortraitPair("person");
  if (art) await setActorArt(actor, art.img);
};

/**
 * Make one NPC.
 * @param {object} o
 * @param {"monster"|"person"|"hireling"|"companion"|"transport"} o.kind
 * @param {string} [o.name]      blank for random (the monster's own name for a monster, the item's for an animal)
 * @param {string} [o.monster]   a bestiary entry's id, or "" for a random one
 * @param {"roll"|"average"} [o.hp]
 * @param {string} [o.hireling]  a key of hirelingChoices()
 * @param {string} [o.carrier]   an animal or vehicle: one of carrierChoices()' uuids ("" for the first)
 * @param {string} [o.assignedTo] the party member (a character's id) it is assigned to: its employer, the knave a
 *                               companion follows or an animal belongs to ("" for no one yet). `employer` and
 *                               `carrierOf` are the older names, still read.
 * @returns {Promise<Actor|null>}
 */
export const createNpc = async ({
  kind = "monster", name = "", monster = "", hp = "roll", hireling = "hireling", carrier = "", assignedTo = "", employer = "", carrierOf = "",
} = {}) => {
  if (!game.user.isGM) return null;
  // The party member it is assigned to: its system.employer, and the Party folder for it (user, 2026-12-13).
  const knaveFor = game.actors.get(assignedTo || employer || carrierOf || "");
  const assigned = knaveFor?.type === "character" ? knaveFor : null;
  const partyId = assigned ? (partyFolder()?.id ?? null) : null;
  let actor = null;
  if (kind === "transport") {
    // Only an item the window offers: the GM's own or the price list's, with slots.
    const choices = await carrierChoices();
    const pick = choices.find((c) => c.uuid === carrier) ?? (carrier ? null : choices[0]);
    const item = pick ? await fromUuid(pick.uuid) : null;
    if (!isCarrier(item)) { ui.notifications.warn("KNAVERY.Npc.NoCarriers", { localize: true }); return null; }
    actor = await Actor.implementation.create(transportActorData(item, assigned, name), { knNoLog: true });
  } else if (kind === "monster") {
    const pack = game.packs.get(MONSTER_PACK);
    const index = pack ? await pack.getIndex() : null;
    if (!index?.size) { ui.notifications.warn("KNAVERY.Npc.NoBestiary", { localize: true }); return null; }
    const id = monster && index.has(monster) ? monster : [...index.keys()][Math.floor(Math.random() * index.size)];
    const doc = await pack.getDocument(id);
    const data = doc.toObject();
    delete data._id;
    const life = await monsterHp(data.system?.level, hp);
    foundry.utils.setProperty(data, "system.hp", { value: life.max, max: life.max });
    if (name) { data.name = name; foundry.utils.setProperty(data, "prototypeToken.name", name); }
    if (assigned) foundry.utils.setProperty(data, "system.employer", assigned.id);
    if (partyId) data.folder = partyId;
    actor = await Actor.create(data);
    if (actor && life.roll) {
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor }),
        whisper: game.users.filter((u) => u.isGM).map((u) => u.id),
        rolls: [life.roll],
        content: `<div class="knavery-roll-card kind-generation"><p>${esc(F("KNAVERY.Npc.HpCard", { name: actor.name, formula: life.roll.formula, max: life.max }))}</p></div>`,
      });
    }
  } else {
    const choices = hirelingChoices();
    const line = kind === "hireling" ? (choices[hireling] ?? Object.values(choices)[0])
      : { ...NPC_PERSON, wage: 0, period: "month", label: kind === "companion" ? "KNAVERY.Npc.Kind.companion" : "KNAVERY.Npc.Kind.person" };
    actor = await Actor.create({
      name: L(line.label),
      type: "npc",
      ...(partyId ? { folder: partyId } : {}),
      system: {
        // A companion (Knave 2e p53, p59) travels with a knave: a half share of XP, no morale tests.
        role: kind === "hireling" ? "hireling" : (kind === "companion" ? "companion" : "npc"),
        ...(assigned ? { employer: assigned.id } : {}),
        level: 1, hp: { value: 3, max: 3 }, armorClass: line.armorClass, morale: line.morale, wage: line.wage, wagePeriod: line.period,
        movement: "40'",
      },
    });
    if (actor) {
      await actor.createEmbeddedDocuments("Item", [WEAPONS[line.weapon]()], { knNoLog: true });
      await dressPerson(actor, name);
    }
  }
  actor?.sheet.render(true);
  return actor;
};

/** The five kinds of NPC, step 1's tiles, in order. */
const NPC_KINDS = [
  { kind: "monster", icon: "fas fa-dragon" },
  { kind: "person", icon: "fas fa-user" },
  { kind: "hireling", icon: "fas fa-coins" },
  { kind: "companion", icon: "fas fa-user-group" },
  { kind: "transport", icon: "fas fa-horse" },
];
/** How step 2 names the party member, per kind (an NPC sheet labels its link the same, actor-sheet.js). */
export const ASSIGN_LABELS = {
  monster: "KNAVERY.Npc.AssignedTo", person: "KNAVERY.Npc.AssignedTo", hireling: "KNAVERY.Employer",
  companion: "KNAVERY.Npc.CompanionOf", transport: "KNAVERY.Transport.BelongsTo",
};
/** The party members an NPC may be assigned to: the Party folder's characters, else every character a player owns. */
export const assignableKnaves = () => {
  const inParty = partyCharacters();
  const list = inParty.length ? inParty : game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner);
  return list.map((a) => ({ id: a.id, name: a.name }));
};

/** Step 1: the five tiles, each with its line (core escapes labels, so the line goes in here). The kind, or null. */
const pickNpcKind = () => foundry.applications.api.DialogV2.wait({
  window: { title: L("KNAVERY.CreateNpc"), icon: "fas fa-users" },
  classes: ["knavery", "knavery-create", "knavery-create-npc"],
  position: { width: 560 },
  content: `<p class="kn-npc-prompt">${esc(L("KNAVERY.Npc.WhatKind"))}</p>`,
  render: (_e, dialog) => {
    for (const { kind } of NPC_KINDS) {
      const button = dialog.element.querySelector(`.form-footer button[data-action="${kind}"]`);
      if (!button || button.querySelector(".kn-create-sub")) continue;
      const sub = document.createElement("span");
      sub.className = "kn-create-sub";
      sub.textContent = L(`KNAVERY.Npc.Hint.${kind}`);
      button.append(sub);
    }
  },
  buttons: NPC_KINDS.map(({ kind, icon }, i) => ({ action: kind, label: `KNAVERY.Npc.Kind.${kind}`, icon, default: i === 0, callback: () => kind })),
  rejectClose: false,
});

/** Step 2: that kind's options and the party member. Its choice, "back", or null. */
const npcOptions = async (kind) => {
  const pack = kind === "monster" ? game.packs.get(MONSTER_PACK) : null;
  const index = pack ? await pack.getIndex() : [];
  const content = await foundry.applications.handlebars.renderTemplate(`${SYS_PATH}/templates/dialog/create-npc.html`, {
    idp: foundry.utils.randomID(), // ids unique to this window
    kind,
    namePlaceholder: L({ monster: "KNAVERY.Npc.NameMonster", transport: "KNAVERY.Npc.NameCarrier" }[kind] ?? "KNAVERY.Gen.NameHint"),
    monsters: [...index].map((e) => ({ id: e._id, name: e.name })).sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang)),
    hirelings: kind === "hireling" ? Object.entries(hirelingChoices()).map(([key, h]) => ({
      key, label: F(h.period === "day" ? "KNAVERY.Npc.HirelingWageDay" : "KNAVERY.Npc.HirelingWage", { kind: L(h.label), wage: h.wage }),
    })) : [],
    carriers: kind === "transport" ? await carrierChoices() : [],
    assignLabel: L(ASSIGN_LABELS[kind]),
    party: assignableKnaves(),
  });
  const read = (_e, b) => {
    const f = b.form.elements;
    return {
      kind, name: f.name.value.trim(), monster: f.monster?.value ?? "", hp: f.hp?.value ?? "roll", hireling: f.hireling?.value ?? "",
      carrier: f.carrier?.value ?? "", assignedTo: f.assignedTo?.value ?? "",
    };
  };
  return foundry.applications.api.DialogV2.wait({
    window: { title: F("KNAVERY.Npc.CreateKind", { kind: L(`KNAVERY.Npc.Kind.${kind}`) }), icon: NPC_KINDS.find((k) => k.kind === kind)?.icon ?? "fas fa-users" },
    classes: ["knavery", "knavery-npc-step"],
    position: { width: 480 },
    content,
    buttons: [
      { action: "back", label: "KNAVERY.Npc.Back", icon: "fas fa-arrow-left", type: "button", callback: () => "back" },
      { action: "create", label: "KNAVERY.Npc.Create", icon: "fas fa-check", default: true, callback: read },
    ],
    rejectClose: false,
  });
};

/** The Create NPC window, in two steps: the kind, then its options (Back returns to the kinds). */
export const createNpcInteractive = async () => {
  if (!game.user.isGM) return null;
  for (;;) {
    const kind = await pickNpcKind();
    if (!NPC_KINDS.some((k) => k.kind === kind)) return null;
    const choice = await npcOptions(kind);
    if (choice === "back") continue;
    if (!choice || typeof choice !== "object") return null;
    return createNpc(choice);
  }
};
