/**
 * The Actor document: inventory arithmetic, damage and wounds, rest, level-up
 * bookkeeping and the change log. Rolls live in rolls.js; the sheet only calls.
 */
import { ABILITIES, FLAG_SCOPE, MAX_ARMOR_POINTS, SETTINGS_NS, SYS_PATH } from "../config.js";
import {
  postActorChanges, postItemChanges, postItemUpdates, stashAudit, stashItemAudit,
} from "../change-log.js";
import { stripLockedChanges } from "../edit-gates.js";
import { healingRule, setting, usesWounds } from "../rules.js";
import { isKind } from "../keys.js";
import { isDutyGM } from "../duty.js";
import { fileInParty } from "../party.js";
import { isDroppedItems, PILE_IMG, stripPileChanges } from "../dropped.js";
import { carriersOf, isTransport } from "../transport.js";
import { burningLight, LIGHT_MARK } from "../token-light.js";
import { crossbowSlots, isFailedCareerItem } from "../homebrew.js";
import { priceForOf } from "../treasure.js";
import { esc, F, P } from "../i18n.js";

/**
 * Whether a plain item can take `data` onto its stack: same name, picture and bundle, and the same worth (price, how
 * many the price buys, treasure, counted for XP), badge and Blessing, so a stack never mixes counted loot with
 * uncounted or a priced thing with a free one (review #4). How many the price buys is compared as read (treasure.js
 * priceForOf), so a copy of the shop's Candles made before Price for (blank, reading 10) joins a new one (10).
 * `item` may be a document or data; the caller checks equipped and career marks.
 */
export const stacksWith = (item, data) => {
  if (item?.type !== "item" || data?.type !== "item" || item.name !== data.name || item.img !== data.img) return false;
  const a = item.system ?? {};
  const b = data.system ?? {};
  return (a.bundle ?? 1) === (b.bundle ?? 1) && (Number(a.cost) || 0) === (Number(b.cost) || 0)
    && priceForOf(item) === priceForOf(data)
    && !!a.treasure === !!b.treasure && !!a.treasureCounted === !!b.treasureCounted
    && (a.kind || "ordinary") === (b.kind || "ordinary") && (a.blessing ?? "") === (b.blessing ?? "");
};

/** Food: an item of kind "rations" (keys.js: its flag, else its name). */
export const isRations = (item) => isKind(item, "rations");
/** Torches (kind "torch"): hazard.js burns them, the Inventory Hacks bundle them. */
export const isTorch = (item) => isKind(item, "torch");
/** The GM's per-slot bundles (Configure Inventory, Hacks), 1 when they cannot be read yet. */
const perSlot = (key) => Math.max(1, Number(setting(key, 1)) || 1);
export const rationsPerSlot = () => perSlot("rations-per-slot");
export const torchesPerSlot = () => perSlot("torches-per-slot");
/** The bundle the GM's Hacks give an item by its name, or null when the item keeps its own. */
export const hackBundle = (item) => (isRations(item) ? rationsPerSlot() : isTorch(item) ? torchesPerSlot() : null);

/** How many inventory slots one owned item fills. */
export const slotsForItem = (item) => {
  const s = item.system;
  if (item.type === "career") return 0;
  if (s.weightless) return 0;
  // The Failed Career rule (user, 2026-12-23): what the failed career gave weighs nothing on its knave.
  if (isFailedCareerItem(item)) return 0;
  const qty = Math.max(0, s.quantity ?? 1);
  // Rations and torches share a slot by the GM's settings (default 1, as both books read).
  const bundle = hackBundle(item) ?? Math.max(1, s.bundle ?? 1);
  // Crossbows take two slots (homebrew, user 2026-12-23): two at most, else the item's own.
  return Math.ceil(qty / bundle) * (crossbowSlots(item) ?? (s.slots ?? 1));
};

/** Types that live in the inventory list (careers do not). */
export const INVENTORY_TYPES = ["item", "weapon", "armor", "spellbook", "transport"];

/**
 * Whether an item may share a slot with other small gear (Knave 2e p6, a group of small items that fit in one hand;
 * user, 2026-12-13): plain gear (type item) that takes one slot or less on its own. Weapons, armor, spellbooks and
 * transport rows never share.
 */
export const canShareSlot = (item) => {
  if (item?.type !== "item") return false;
  const n = slotsForItem(item);
  return n > 0 && n <= 1;
};

/**
 * The shared slots among `items`: key -> the items in it, in the order given, for every key two or more items that
 * may share carry. A key on one item alone is no group.
 * @param {Item[]} items
 * @returns {Map<string, Item[]>}
 */
export const slotGroups = (items) => {
  const by = new Map();
  for (const item of items) {
    const key = canShareSlot(item) ? String(item.system.slotGroup ?? "") : "";
    if (!key) continue;
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(item);
  }
  for (const [key, list] of by) if (list.length < 2) by.delete(key);
  return by;
};

/** The shared slot an item is in, as its key, or "" (see slotGroups). */
export const sharedSlotOf = (item, groups) => {
  const key = canShareSlot(item) ? String(item.system.slotGroup ?? "") : "";
  return key && groups.has(key) ? key : "";
};

export class KnaveryActor extends Actor {
  /* -------------------------------------------- */
  /*  Creation defaults                            */
  /* -------------------------------------------- */

  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    // Knave's defaults are for Knave's own types. A module's actor type (a
    // Penny Dreadful PC, say) is built with this class too, and fell into the
    // NPC branch below: the monster icon when it had no picture, and an "hp"
    // bar it does not have. (Its token stays hostile: that is core's default.)
    // An item pile (dropped.js, 2026-12-20): a chest, its token neutral; nothing else of Knave's.
    if (this.type === "pile") {
      const pile = {};
      if (!data.img) {
        pile.img = PILE_IMG;
        const tex = this.prototypeToken.texture.src;
        if (!tex || tex === CONST.DEFAULT_TOKEN) pile["prototypeToken.texture.src"] = PILE_IMG;
      }
      if (data.prototypeToken?.disposition === undefined) pile["prototypeToken.disposition"] = CONST.TOKEN_DISPOSITIONS.NEUTRAL;
      this.updateSource(pile);
      return true;
    }
    if (this.type !== "character" && this.type !== "npc") return true;
    // Defaults only: what the creation data says wins, so a duplicate or an
    // import keeps the token the GM set up (Air Bladder's rule).
    const updates = {};
    const token = data.prototypeToken ?? {};
    const D = CONST.TOKEN_DISPOSITIONS;
    let observers = false;
    if (this.type === "character") {
      if (token.actorLink === undefined) updates["prototypeToken.actorLink"] = true;
      // Every player can read the party's sheets, not change them (Observer; user, 2026-12-12; Limited before).
      observers = (data.ownership?.default ?? 0) === 0;
      if (token.disposition === undefined) updates["prototypeToken.disposition"] = D.FRIENDLY;
      // Foundry's blank portrait until one is picked or rolled (user, 2026-11-14).
      if (!data.img) updates.img = CONST.DEFAULT_TOKEN;
      // Into the Party folder unless a folder was chosen (party.js).
      const folder = fileInParty(this, data, options);
      if (folder) updates.folder = folder;
    } else {
      // Monsters are hostile, people met on the road neutral, the party's hirelings and companions friendly.
      const role = data.system?.role ?? "monster";
      const disposition = role === "monster" ? D.HOSTILE : (role === "npc" ? D.NEUTRAL : D.FRIENDLY);
      if (token.disposition === undefined) updates["prototypeToken.disposition"] = disposition;
      if (!data.img) updates.img = `${SYS_PATH}/icons/monster.svg`;
    }
    if (token.bar1?.attribute === undefined) updates["prototypeToken.bar1.attribute"] = "hp";
    this.updateSource(updates);
    // A new object, never a write into the one the actor holds: on 14.368 to 14.370 core hands every document made
    // without ownership the same object, its field's initial, so a write into it reached every document made after
    // it in the session (Air Bladder's and Pumpkin Coach's finding). Last, after every updateSource.
    if (observers) this._source.ownership = { ...(this._source.ownership ?? {}), default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER };
    return true;
  }

  /* -------------------------------------------- */
  /*  Derived inventory values                     */
  /* -------------------------------------------- */

  /**
   * Inventory items in sheet order: by sort, with the other items of a shared slot pulled up under its first (Knave 2e
   * p6), so the sheet, wounds, ammo's first stack and the printed sheet all read one order.
   */
  get inventory() {
    const sorted = this.items.filter((i) => INVENTORY_TYPES.includes(i.type))
      .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    const groups = slotGroups(sorted);
    if (!groups.size) return sorted;
    const out = [];
    const placed = new Set();
    for (const item of sorted) {
      if (placed.has(item.id)) continue;
      const key = sharedSlotOf(item, groups);
      for (const x of key ? groups.get(key) : [item]) { out.push(x); placed.add(x.id); }
    }
    return out;
  }

  /** Armor points from worn armor: one per equipped, unbroken piece, max seven. An animal or vehicle wears none. */
  calcArmorPoints() {
    if (this.type === "npc" && this.system.role === "transport") return 0;
    const ap = this.items
      .filter((i) => i.type === "armor" && i.system.equipped && !i.system.broken)
      .reduce((n, i) => n + (i.system.points ?? 1), 0);
    return Math.min(ap, MAX_ARMOR_POINTS);
  }

  calcSlotsUsed() {
    const s = this.system;
    // A shared slot counts once, as one slot, whatever it holds (Knave 2e p6).
    const inv = this.inventory;
    const groups = slotGroups(inv);
    const items = inv.reduce((n, i) => n + (sharedSlotOf(i, groups) ? 0 : slotsForItem(i)), 0) + groups.size;
    return items + (s.coinSlots ?? 0) + (this.type === "character" ? (s.wounds ?? 0) : 0);
  }

  /**
   * Lay the inventory out slot by slot, the way the rules read wounds: they
   * fill slots from the highest down, and whatever sits in a wounded slot must
   * be dropped. Returns a map itemId -> { first, last, wounded }: the whole slots an item touches, so two items of
   * Slots 0.5 are both in one slot, wounded with it (review #5: the first had taken no slot number at all).
   */
  slotLayout() {
    const s = this.system;
    const max = s.slotsMax ?? 0;
    const firstWounded = max - (s.wounds ?? 0) + 1;
    const layout = new Map();
    const inv = this.inventory;
    const groups = slotGroups(inv);
    // The slots filled so far, halves included.
    let used = 0;
    for (const item of inv) {
      const n = slotsForItem(item);
      if (!n) { layout.set(item.id, { first: null, last: null, wounded: false }); continue; }
      // A shared slot: one slot at its first item, the same for every item in it, with its place for the bracket.
      const key = sharedSlotOf(item, groups);
      if (key) {
        const list = groups.get(key);
        const at = list.indexOf(item);
        // A slot of its own, after any part-filled one.
        const first = at === 0 ? Math.ceil(used) + 1 : layout.get(list[0].id).first;
        if (at === 0) used = first;
        layout.set(item.id, {
          first, last: first, wounded: (s.wounds ?? 0) > 0 && first >= firstWounded,
          shared: at === 0 ? "first" : at === list.length - 1 ? "last" : "mid",
        });
        continue;
      }
      const first = Math.floor(used) + 1;
      used += n;
      const last = Math.max(first, Math.ceil(used));
      layout.set(item.id, { first, last, wounded: (s.wounds ?? 0) > 0 && last >= firstWounded });
    }
    return layout;
  }

  /**
   * Add items, stacking plain items onto an identical unequipped row (`stacksWith`) instead of adding a second row.
   */
  async addItems(dataList, options = {}) {
    const create = [];
    const bump = new Map();
    for (const data of dataList) {
      const qty = Number(data.system?.quantity ?? 1) || 1;
      // Never onto a career's own item: that mark belongs to that one row.
      const same = this.items.find((i) => !i.system.equipped && !i.getFlag(FLAG_SCOPE, "fromCareer") && stacksWith(i, data));
      if (same) bump.set(same.id, (bump.get(same.id) ?? same.system.quantity ?? 1) + qty);
      else {
        const pending = create.find((c) => stacksWith(c, data));
        if (pending) pending.system.quantity = (pending.system.quantity ?? 1) + qty;
        else create.push(foundry.utils.deepClone(data));
      }
    }
    if (bump.size) {
      await this.updateEmbeddedDocuments("Item", [...bump].map(([_id, q]) => ({ _id, "system.quantity": q })), options);
    }
    return create.length ? this.createEmbeddedDocuments("Item", create, options) : [];
  }

  get overburdened() {
    return this.type === "character" && this.calcSlotsUsed() > (this.system.slotsMax ?? 0);
  }

  /** An animal or vehicle loaded past its capacity: allowed, and its count shows red (user ruling 2026-12-12). */
  get overloaded() {
    return this.type === "npc" && this.system.role === "transport" && this.calcSlotsUsed() > (this.system.slotsMax ?? 0);
  }

  /**
   * After core's last pass of Active Effects, the lit light this actor carries (token-light.js `burningLight`: null for
   * a module's own actor type, an animal or vehicle, or with the setting off), which its tokens lay over their own.
   * While there is one, a marker change joins `tokenActiveEffectChanges.final`: core redraws the actor's tokens after
   * an item change only while that list holds something (client/documents/token.mjs _onRelatedUpdate).
   */
  applyActiveEffects(phase) {
    super.applyActiveEffects(phase);
    if (phase !== "final") return;
    this.carriedLight = burningLight(this);
    if (!this.carriedLight) return;
    const list = (this.tokenActiveEffectChanges.final ??= []);
    if (!list.some((c) => c.key === LIGHT_MARK)) {
      list.push({ key: LIGHT_MARK, type: "override", value: this.carriedLight.kind, phase: "final", priority: 0 });
    }
  }

  getRollData() {
    const data = super.getRollData();
    // A module's own actor type (a Penny Dreadful PC, say) has none of Knave's
    // abilities, and core asks every actor for its roll data while applying
    // effects (client/documents/actor.mjs:238), so reading them threw "Failed
    // data preparation" for each such actor. Leave its roll data as core made it.
    if (this.type !== "character" && this.type !== "npc") return data;
    for (const k of ABILITIES) data[k] = this.type === "npc" ? this.system.bonusFor(k) : this.system.abilities[k].value;
    data.LVL = this.system.level ?? 0;
    return data;
  }

  /** The bonus added to a check with `ability`. */
  abilityBonus(ability) {
    if (this.type === "npc") return this.system.bonusFor(ability);
    // An item pile or another module's actor has no abilities.
    return this.system.abilities?.[ability]?.value ?? 0;
  }

  /* -------------------------------------------- */
  /*  Damage, wounds and healing                   */
  /* -------------------------------------------- */

  /**
   * Apply damage the Knave way.
   *   character: HP first, then each point beyond fills a slot with a wound.
   *              Direct damage skips HP and wounds straight away.
   *              Under Knave 1e's death rule (p5): HP only, to -1 at most; 0 is
   *              unconscious, below 0 dead; direct damage is ordinary damage.
   *   npc:       HP only; direct damage is tripled. Dead at 0 HP.
   *   animal or vehicle (role "transport", transport.js; user ruling 2026-12-12): nothing at all until the GM
   *              gives it HP (`noHp`: the card says so; never dead or defeated); then HP only, direct damage
   *              not tripled, no wounds, dead at 0 HP. Its load stays on its sheet.
   * @returns {Promise<{hpLost:number, wounds:number, dead:boolean, noHp?:boolean}>}
   */
  async applyDamage(amount, { direct = false, source = "" } = {}) {
    amount = Math.max(0, Math.floor(Number(amount) || 0));
    const s = this.system;
    const out = { hpLost: 0, wounds: 0, dead: false, amount, direct };
    if (!amount) return out;
    // An item pile (dropped.js) or another module's actor has no HP: nothing happens.
    if (this.type !== "character" && this.type !== "npc") return out;

    // An animal's or vehicle's direct damage is ordinary damage, and its card says so.
    const carrier = isTransport(this);
    if (carrier) out.direct = false;
    if (carrier && !(s.hp.max > 0)) {
      // HP still blank (0 of 0, as it was led out): nothing changes, and the card says the GM has not set them.
      out.noHp = true;
      await this.#postDamageCard(out, source);
      return out;
    }
    if (this.type === "npc") {
      const dmg = direct && !carrier ? amount * 3 : amount;
      const hp = Math.max(0, s.hp.value - dmg);
      out.hpLost = s.hp.value - hp;
      out.dead = hp <= 0;
      await this.update({ "system.hp.value": hp }, { knNoLog: true });
    } else if (!usesWounds()) {
      const hp = Math.max(-1, s.hp.value - amount);
      out.hpLost = s.hp.value - hp;
      out.dead = hp < 0;
      out.unconscious = hp === 0;
      out.direct = false;
      await this.update({ "system.hp.value": hp }, { knNoLog: true });
    } else {
      let remaining = amount;
      // A Knave 1e -1 left over after a switch to wounds soaks nothing, and never adds a wound (review #4).
      let hp = Math.max(0, s.hp.value);
      if (!direct) {
        const soak = Math.min(hp, remaining);
        hp -= soak;
        remaining -= soak;
        out.hpLost = soak;
      }
      const woundsBefore = s.wounds;
      const wounds = Math.min(s.slotsMax, woundsBefore + remaining);
      out.wounds = wounds - woundsBefore;
      out.dead = wounds >= s.slotsMax;
      await this.update({ "system.hp.value": hp, "system.wounds": wounds }, { knNoLog: true });
      if (out.wounds && game.settings.get(SETTINGS_NS, "hard-mode-wounds")) await this.#breakWoundedItems();
    }
    await this.#postDamageCard(out, source);
    await this.#syncDefeated(out);
    return out;
  }

  /**
   * The tracker follows a fall (0.3.0): dead marks the combatant defeated with core's overlay, Knave 1e's
   * 0 HP puts the character unconscious. Only on the way down, and only what this set (the `auto*` flags)
   * is cleared again on healing (`#clearDefeated`), so the GM's own skull, and a condition the GM applied
   * by hand, always win. Runs where the damage was applied: a GM's client, or the owner's own (a player
   * applying their card to their own knave; an owner may write a Combatant's `defeated` and flags); a
   * player's damage to anyone else arrives through the relay, on the GM's client.
   */
  async #syncDefeated(out) {
    if (!game.user.isGM && !this.isOwner) return;
    const combatant = game.combat?.combatants.find((c) => c.actor === this);
    if (out.dead) {
      if (combatant && !combatant.isDefeated) await combatant.update({ defeated: true, flags: { [FLAG_SCOPE]: { autoDefeated: true } } });
      if (!this.statuses.has(CONFIG.specialStatusEffects.DEFEATED)) {
        await this.toggleStatusEffect(CONFIG.specialStatusEffects.DEFEATED, { active: true, overlay: true });
        await this.setFlag(FLAG_SCOPE, "autoDead", true);
      }
    } else if (out.unconscious && !this.statuses.has("unconscious")) {
      await this.toggleStatusEffect("unconscious", { active: true });
      await this.setFlag(FLAG_SCOPE, "autoUnconscious", true);
    }
  }

  /** Healed back over the line: what `#syncDefeated` set comes off again (never a hand-applied condition). Active GM only. */
  async #clearDefeated() {
    const s = this.system;
    const alive = this.type === "npc" ? s.hp.value > 0 : (usesWounds() ? s.wounds < s.slotsMax : s.hp.value >= 0);
    if (!alive) return;
    if (this.type === "character" && s.hp.value > 0 && this.getFlag(FLAG_SCOPE, "autoUnconscious")) {
      if (this.statuses.has("unconscious")) await this.toggleStatusEffect("unconscious", { active: false });
      await this.unsetFlag(FLAG_SCOPE, "autoUnconscious");
    }
    if (this.getFlag(FLAG_SCOPE, "autoDead")) {
      if (this.statuses.has(CONFIG.specialStatusEffects.DEFEATED)) await this.toggleStatusEffect(CONFIG.specialStatusEffects.DEFEATED, { active: false });
      await this.unsetFlag(FLAG_SCOPE, "autoDead");
    }
    const combatant = game.combat?.combatants.find((c) => c.actor === this);
    if (combatant?.isDefeated && combatant.getFlag(FLAG_SCOPE, "autoDefeated")) {
      // The ForcedDeletion operator: `-=key` is deprecated {since: 14, until: 16}.
      await combatant.update({ defeated: false, flags: { [FLAG_SCOPE]: { autoDefeated: new foundry.data.operators.ForcedDeletion() } } });
    }
  }

  /** Hard mode: whatever sits in a wounded slot breaks. */
  async #breakWoundedItems() {
    const layout = this.slotLayout();
    const updates = this.inventory
      .filter((i) => layout.get(i.id)?.wounded && !i.system.broken && i.type !== "career")
      .map((i) => ({ _id: i.id, "system.broken": true }));
    if (updates.length) await this.updateEmbeddedDocuments("Item", updates, { knNoLog: true });
  }

  async #postDamageCard(out, source) {
    const name = foundry.utils.escapeHTML(this.token?.name ?? this.prototypeToken?.name ?? this.name);
    const parts = [];
    if (out.hpLost) parts.push(game.i18n.format("KNAVERY.Damage.HpLost", { n: out.hpLost }));
    if (out.wounds) parts.push(P("KNAVERY.Damage.WoundsTaken", out.wounds));
    if (out.noHp) parts.push(game.i18n.format("KNAVERY.Damage.NoHp", { name }));
    if (!parts.length) parts.push(game.i18n.localize("KNAVERY.Damage.NoEffect"));
    const src = source ? `<p class="dmg-source">${foundry.utils.escapeHTML(source)}</p>` : "";
    const dead = out.dead
      ? `<div class="status-banner status-dead"><i class="fas fa-skull"></i> ${game.i18n.format("KNAVERY.Damage.Dead", { name })}</div>`
      : out.unconscious
        ? `<div class="status-banner status-unconscious"><i class="fas fa-bed"></i> ${game.i18n.format("KNAVERY.Damage.Unconscious", { name })}</div>`
        : "";
    const drop = out.wounds && this.type === "character"
      ? `<p class="dmg-drop">${game.i18n.localize("KNAVERY.Damage.DropWounded")}</p>` : "";
    // A token hidden from the players keeps its name and fate between the GMs.
    const whisper = this.token?.hidden ? game.users.filter((u) => u.isGM).map((u) => u.id) : [];
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      content: `<div class="knavery-damage-card"><h3>${game.i18n.format(out.direct ? "KNAVERY.Damage.DirectTitle" : "KNAVERY.Damage.Title", { name, n: out.amount })}</h3>`
        + `${src}<p>${parts.join(" · ")}</p>${drop}${dead}</div>`,
      whisper,
    });
  }

  /**
   * A night's rest (Knave 2e p12). Spellbooks are ready again (a new day). HP
   * returns to max only if the character slept two watches and ate a meal; in a
   * safe haven that night also heals one wound. With no arguments: a full night.
   * Under Knave 1e's healing rule (p5) the night heals d8 + CON bonus, and a safe
   * haven all HP; the dead do not heal. A meal eats a ration from the knave's own pack, else from a mule or cart of
   * theirs the user owns. Posts a short card saying what happened, last.
   */
  async rest({ slept = true, ate = true, haven = false } = {}) {
    if (this.type !== "character" && this.type !== "npc") return null;
    const s = this.system;
    const healed = slept && ate;
    const k1e = healingRule() === "knave1e" && this.type === "character";
    const healWound = !k1e && healed && haven && s.wounds > 0;
    const update = { "system.spellsCastToday": 0 };
    let hpLine;
    if (k1e && healed && s.hp.value < 0) hpLine = game.i18n.localize("KNAVERY.RestCard.Dead");
    else if (k1e && healed && !haven) {
      const con = s.abilities.CON?.value ?? 0;
      const roll = await new Roll(`1d8 + ${con}`).evaluate();
      const hp = Math.min(s.hp.max, s.hp.value + Math.max(0, roll.total));
      update["system.hp.value"] = hp;
      hpLine = F("KNAVERY.RestCard.Healed1e", { n: hp - s.hp.value, die: roll.dice[0].total, con, hp, max: s.hp.max });
    } else if (healed) {
      update["system.hp.value"] = s.hp.max;
      hpLine = F(k1e ? "KNAVERY.RestCard.Haven1e" : "KNAVERY.RestCard.Hp", { max: s.hp.max });
    } else hpLine = F(k1e ? "KNAVERY.RestCard.NoHp1e" : "KNAVERY.RestCard.NoHp", { hp: s.hp.value });
    if (healWound) update["system.wounds"] = s.wounds - 1;
    await this.update(update, { knLogAction: "KNAVERY.Rest" });
    const books = this.items.filter((i) => i.type === "spellbook" && i.system.castToday)
      .map((i) => ({ _id: i.id, "system.castToday": false }));
    if (books.length) await this.updateEmbeddedDocuments("Item", books, { knNoLog: true });
    // A meal eats a ration (0.3.0): the stack with the fewest left; an empty pack is said so. With none in the knave's
    // own pack, one packed on an animal or vehicle that belongs to the knave and that this user owns, by the same rule,
    // and the card names it (user ruling 2026-12-12, transport.js). One the user only observes is left alone.
    let ateLine = null;
    if (ate && this.type === "character") {
      const fewest = (items) => items.filter((i) => isRations(i) && (i.system.quantity ?? 1) > 0)
        .sort((a, b) => (a.system.quantity ?? 1) - (b.system.quantity ?? 1))[0];
      const food = fewest([...this.items]) ?? fewest(carriersOf(this).filter((a) => a.isOwner).flatMap((a) => [...a.items]));
      if (food) {
        const q = food.system.quantity ?? 1;
        if (q > 1) await food.update({ "system.quantity": q - 1 }, { knNoLog: true });
        else await food.delete({ knNoLog: true });
        ateLine = food.parent === this ? F("KNAVERY.RestCard.Ate", { item: food.name, left: q - 1 })
          : F("KNAVERY.RestCard.AteFrom", { item: food.name, left: q - 1, carrier: food.parent.name });
      } else ateLine = game.i18n.localize("KNAVERY.RestCard.NoRations");
    }
    const lines = [
      hpLine,
      ...(ateLine ? [ateLine] : []),
      ...(healWound ? [game.i18n.localize("KNAVERY.RestCard.Wound")] : []),
      game.i18n.localize("KNAVERY.RestCard.Spells"),
    ];
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      content: `<div class="knavery-roll-card kind-rest"><header class="card-title"><h3><i class="fas fa-campfire"></i> `
        + `${esc(F("KNAVERY.RestCard.Title", { name: this.name }))}</h3></header>`
        + `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></div>`,
    });
  }

  async healWound() {
    if (!this.system.wounds) return;
    await this.update({ "system.wounds": this.system.wounds - 1 }, { knLogAction: "KNAVERY.HealWound" });
  }

  /* -------------------------------------------- */
  /*  Change log plumbing                          */
  /* -------------------------------------------- */

  async _preUpdate(changed, options, user) {
    if ((await super._preUpdate(changed, options, user)) === false) return false;
    // Char Gen Mode's fields on a character; on an NPC, whom it belongs to and an animal's or vehicle's own fields.
    const locked = stripLockedChanges(this, changed, options, user);
    if (locked && user.id === game.user.id) ui.notifications.warn(locked, { localize: true });
    // Dropped Items itself is the GM's to rename or change; everyone fills and empties it (dropped.js).
    if (stripPileChanges(this, changed, user) && user.id === game.user.id) {
      ui.notifications.warn("KNAVERY.Dropped.Protected", { localize: true });
    }
    const audit = stashAudit(this, changed);
    if (audit) (options.knavery ??= {})[this.id] = { audit };
    return true;
  }

  /** Dropped Items, which every player owns, is deleted only by a GM (dropped.js; client-side, as the other gates). */
  async _preDelete(options, user) {
    if ((await super._preDelete(options, user)) === false) return false;
    if (isDroppedItems(this) && !user.isGM) {
      if (user.id === game.user.id) ui.notifications.warn("KNAVERY.Dropped.Protected", { localize: true });
      return false;
    }
    return true;
  }

  _onUpdate(changed, options, userId) {
    super._onUpdate(changed, options, userId);
    postActorChanges(this, options.knavery?.[this.id]?.audit, options, userId);
    if (isDutyGM() && (foundry.utils.hasProperty(changed, "system.hp.value") || foundry.utils.hasProperty(changed, "system.wounds"))) {
      this.#clearDefeated();
    }
  }

  _onCreateDescendantDocuments(parent, collection, documents, data, options, userId) {
    super._onCreateDescendantDocuments(parent, collection, documents, data, options, userId);
    if (parent === this && collection === "items") postItemChanges(this, true, documents, options, userId);
  }

  _onDeleteDescendantDocuments(parent, collection, documents, ids, options, userId) {
    super._onDeleteDescendantDocuments(parent, collection, documents, ids, options, userId);
    if (parent === this && collection === "items") postItemChanges(this, false, documents, options, userId);
  }

  _preUpdateDescendantDocuments(parent, collection, changes, options, userId) {
    super._preUpdateDescendantDocuments(parent, collection, changes, options, userId);
    if (parent === this && collection === "items") stashItemAudit(this, changes, options);
  }

  _onUpdateDescendantDocuments(parent, collection, documents, changes, options, userId) {
    super._onUpdateDescendantDocuments(parent, collection, documents, changes, options, userId);
    if (parent === this && collection === "items") postItemUpdates(this, documents, options, userId);
  }
}
