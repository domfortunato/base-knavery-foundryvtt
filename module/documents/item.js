/**
 * The Item document: default art per type, a few derived display flags, where an arriving row goes, and a relic's
 * blessing switched off when it arrives or loses its Blessing (relics.js); gear landing on an animal or vehicle arrives
 * unequipped (transport.js); a light arriving on an actor arrives unlit (token-light.js), and one that breaks while lit
 * goes out (lights.js).
 */
import { FLAG_SCOPE, SYS_PATH } from "../config.js";
import { DROPPED_FLAG, isPile } from "../dropped.js";
import { isTransport } from "../transport.js";
import { rangedAbility } from "../rules.js";
import { hackBundle, INVENTORY_TYPES } from "./actor.js";
import { stripLockedItemChanges } from "../edit-gates.js";
import { clearEmptyBroken, goOutWhenBroken } from "../lights.js";
import { fromThisTab } from "../change-log.js";

/**
 * Where an arriving item goes on a character's list (user, 2026-11-14, on every
 * add): weapons, then armor, then spellbooks, then everything else.
 */
const BANDS = { weapon: 0, armor: 1, spellbook: 2 };
const bandOf = (type) => BANDS[type] ?? 3;

const ICONS = {
  item: "generic-item",
  weapon: "weapons",
  armor: "armor",
  spellbook: "spellbook",
  career: "career",
  transport: "cart",
};

export const defaultItemImg = (type, system = {}) => {
  if (type === "spellbook" && system.scroll) return `${SYS_PATH}/icons/spellscroll.svg`;
  return `${SYS_PATH}/icons/${ICONS[type] ?? "generic-item"}.svg`;
};

export class KnaveryItem extends Item {
  /**
   * Place each arriving inventory item, whatever sort it brings (a world or
   * compendium item carries its sidebar's), directly under the
   * last row of its band or a band above it, in the list as the sheet shows it.
   * A new weapon lands under the last weapon, armor under the last armor, and
   * anything else at the bottom. Rows already there keep their order; when two
   * neighbours leave no integer between them (an old sheet with every sort 0),
   * the list is renumbered once, in its current order. `knKeepSort` opts out.
   */
  static async _preCreateOperation(documents, operation, user) {
    if ((await super._preCreateOperation(documents, operation, user)) === false) return false;
    const parent = operation.parent;
    if (parent?.documentName !== "Actor") return undefined;
    const inventory = (d) => INVENTORY_TYPES.includes(d.type);
    if (operation.knKeepSort) return undefined;
    const placing = documents.filter(inventory);
    if (!placing.length) return undefined;
    const D = CONST.SORT_INTEGER_DENSITY;
    const rows = parent.items.filter(inventory)
      .map((i) => ({ id: i.id, band: bandOf(i.type), sort: i.sort ?? 0 }))
      .sort((a, b) => a.sort - b.sort);
    const renumber = async () => {
      const updates = [];
      rows.forEach((r, i) => {
        r.sort = (i + 1) * D;
        if (r.id) updates.push({ _id: r.id, sort: r.sort });
        else r.doc.updateSource({ sort: r.sort });
      });
      if (updates.length) await parent.updateEmbeddedDocuments("Item", updates, { knNoLog: true, render: false });
    };
    for (const doc of placing) {
      const band = bandOf(doc.type);
      let at = 0;
      rows.forEach((r, i) => { if (r.band <= band) at = i + 1; });
      const gap = () => {
        const lo = at > 0 ? rows[at - 1].sort : null;
        const hi = at < rows.length ? rows[at].sort : null;
        if (lo === null && hi === null) return D;
        if (hi === null) return lo + D;
        if (lo === null) return hi - D;
        return hi - lo >= 2 ? Math.floor((lo + hi) / 2) : null;
      };
      let sort = gap();
      if (sort === null) { await renumber(); sort = gap(); }
      doc.updateSource({ sort });
      rows.splice(at, 0, { doc, band, sort });
    }
    return undefined;
  }

  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    const update = {};
    if (!data.img || data.img === Item.DEFAULT_ICON) update.img = defaultItemImg(this.type, data.system);
    // A relic arrives with its blessing switched off, its Blessing kept (user ruling 2026-12-12). A drag between two
    // sheets is a create here and a delete there, so loading it onto another actor, bringing it back and giving it
    // away all pass through this, as do offers, the marketplace and compendium drops. A choice of this system's:
    // item-offer.js resets equip and quantity on its own copy, but this one place covers every way in.
    if (this._source.system?.blessingActive === true) update["system.blessingActive"] = false;
    // Likewise an item arriving on an actor takes a slot of its own (shared slots, user 2026-12-13), and a torch,
    // candle or lantern arrives unlit (token-light.js, 2026-12-20): one given from a lit stack of three no longer leaves
    // two lights burning. Items made with an actor (a duplicate, an import) are not created one by one and keep theirs;
    // one that joins a stack (addItems) takes that stack's state.
    if (this.parent && this._source.system?.slotGroup) update["system.slotGroup"] = "";
    if (this.parent && this._source.system?.lit === true) update["system.lit"] = false;
    // Gear loaded onto an animal or vehicle (transport.js) is carried, not worn or wielded: it arrives unequipped; so does
    // a thing put on an item pile (dropped.js, 2026-12-20).
    const onCarrier = (this.parent?.type === "npc" && this.parent.system?.role === "transport") || isPile(this.parent);
    if (onCarrier && this._source.system?.equipped === true) update["system.equipped"] = false;
    // Where it was dropped and by whom is the pile's record only: taken back, given or copied anywhere else, it goes.
    if (!isPile(this.parent) && this._source.flags?.[FLAG_SCOPE]?.[DROPPED_FLAG] !== undefined) {
      update[`flags.${FLAG_SCOPE}.${DROPPED_FLAG}`] = foundry.data.operators.ForcedDeletion.create();
    }
    if (!foundry.utils.isEmpty(update)) this.updateSource(update);
    return true;
  }

  /**
   * A blessing whose Blessing line is cleared, or whose item stops being a relic, is switched off in the same write
   * (relics.js counts only written ones), so writing it again later never brings it back on past CHA. A light that
   * breaks while lit goes out in the same write.
   */
  async _preUpdate(changed, options, user) {
    if ((await super._preUpdate(changed, options, user)) === false) return false;
    // A transport item's Capacity, Crew and Speed are the GM's (edit-gates.js).
    const locked = stripLockedItemChanges(this, changed, user);
    if (locked && user.id === game.user.id) ui.notifications.warn(locked, { localize: true });
    const src = this._source.system ?? {};
    if (src.blessingActive === true && !foundry.utils.hasProperty(changed, "system.blessingActive")) {
      const kind = foundry.utils.getProperty(changed, "system.kind") ?? src.kind;
      const text = foundry.utils.getProperty(changed, "system.blessing") ?? src.blessing;
      if (kind !== "relic" || !String(text ?? "").trim()) foundry.utils.setProperty(changed, "system.blessingActive", false);
    }
    // A light that breaks while lit goes out in the same write (lights.js; user, 2026-12-21).
    goOutWhenBroken(this, changed);
    // Gear on an animal, a vehicle or a pile is carried, never wielded or worn (review #5: the item sheet's box). Taking
    // one off still works.
    if (foundry.utils.getProperty(changed, "system.equipped") === true && (isTransport(this.parent) || isPile(this.parent))) {
      foundry.utils.setProperty(changed, "system.equipped", false);
    }
    return true;
  }

  /** A torch or candle that went out by breaking with none left: its empty row goes, from the tab that broke it. */
  _onUpdate(changed, options, userId) {
    super._onUpdate(changed, options, userId);
    if (fromThisTab(options, userId)) clearEmptyBroken(this, changed);
  }

  prepareDerivedData() {
    super.prepareDerivedData();
    const s = this.system;
    s.isEquipable = ["weapon", "armor"].includes(this.type);
    s.hasPlusMinus = ["item", "weapon"].includes(this.type)
      && ((s.quantity ?? 1) > 1 || (s.bundle ?? 1) > 1 || (hackBundle(this) ?? 1) > 1
        // An emptied stack (ammo shot to 0, ammo.js) keeps its + to bring it back.
        || (this.type === "item" && (s.quantity ?? 1) === 0));
  }

  /**
   * The ways this weapon attacks: melee, ranged, or both for a "Melee or ranged" weapon (user, 2026-12-13: a dagger or a
   * hand axe; the player chooses in the Attack window, rolls.js).
   */
  get attackModes() {
    const type = this.system.attackType;
    return type === "both" ? ["melee", "ranged"] : [type === "ranged" ? "ranged" : "melee"];
  }

  /** The ability an attack in `mode` rolls: STR in melee; WIS ranged (DEX under the Homebrew rule). */
  attackAbilityFor(mode) {
    return mode === "ranged" ? rangedAbility() : "STR";
  }

  /** The ability an attack with this weapon rolls: STR, or for a ranged one WIS (DEX under the Homebrew rule). A
   *  "Melee or ranged" weapon's is its melee one; the Attack window names both. */
  get attackAbility() {
    return this.attackAbilityFor(this.system.attackType === "ranged" ? "ranged" : "melee");
  }
}
