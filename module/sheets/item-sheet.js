/**
 * One item sheet for every item type. A career's sheet is also where a GM
 * builds a custom background: the fields it adds to the character sheet,
 * the items it grants, and its Active Effects (mechanical modifiers that
 * transfer to whoever holds the career).
 */
import { ARMOR_TYPES, FEATURE_TYPES, ITEM_KINDS, SYS_PATH, defaultQualityMax } from "../config.js";
import { rangedAbility, usesQuality, weaponMods } from "../rules.js";
import { canRepair, hasQuality, qualityOf, repairAny, repairCost, repairsByQuality } from "../quality.js";
import { pickArt } from "../art.js";
import { postItemCard } from "../rolls.js";
import { isRelic } from "../relics.js";
import { ammoField, ammoStored } from "../ammo.js";
import { shippedPriceFor } from "../treasure.js";
import { isNatural } from "../natural.js";
import { mayEditTransport } from "../edit-gates.js";
import { enrichForSheet } from "../clean-html.js";
import { L } from "../i18n.js";
import { isPile } from "../dropped.js";
import { isTransport } from "../transport.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ItemSheetV2 } = foundry.applications.sheets;
const TextEditor = foundry.applications.ux.TextEditor.implementation;

export class KnaveryItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["knavery", "sheet", "item"],
    position: { width: 560, height: 620 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      editImage: KnaveryItemSheet.#onEditImage,
      addFeature: KnaveryItemSheet.#onAddFeature,
      removeFeature: KnaveryItemSheet.#onRemoveFeature,
      removeStartingItem: KnaveryItemSheet.#onRemoveStartingItem,
      createEffect: KnaveryItemSheet.#onCreateEffect,
      editEffect: KnaveryItemSheet.#onEditEffect,
      deleteEffect: KnaveryItemSheet.#onDeleteEffect,
      toggleEffect: KnaveryItemSheet.#onToggleEffect,
      repair: KnaveryItemSheet.#onRepair,
      // Post to chat (1.0.0): the item's owner or a GM, editable sheet or not (rolls.js postItemCard checks).
      itemShowChat: KnaveryItemSheet.#onShowChat,
    },
  };

  static PARTS = {
    form: { template: `${SYS_PATH}/templates/item/item-sheet.html`, scrollable: [""] },
  };

  /** A thing in an item pile is everyone's to take and the GM's to change (dropped.js): read-only for a player. */
  get isEditable() {
    if (isPile(this.document.parent) && !game.user.isGM) return false;
    return super.isEditable;
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const item = this.item;
    const s = item.system;
    Object.assign(context, {
      item,
      system: s,
      editable: this.isEditable,
      idp: this.id,
      isType: Object.fromEntries(["item", "weapon", "armor", "spellbook", "career", "transport"].map((t) => [t, item.type === t])),
      isInventory: item.type !== "career",
      armorTypes: ARMOR_TYPES.map((t) => ({ value: t, label: L(`KNAVERY.ArmorType.${t}`), selected: s.armorType === t })),
      kinds: ITEM_KINDS.map((k) => ({ value: k, label: L(`KNAVERY.ItemKind.${k}`), selected: (s.kind ?? "ordinary") === k })),
      // A relic's Blessing line (relics.js); no active box here: the Inventory row's switch holds the CHA cap.
      isRelic: isRelic(item),
      // How many the price buys (treasure.js): blank shows what it reads instead, a shipped item's own (10 for the
      // shop's Candles) or 1.
      priceFor: { value: s.priceFor ?? "", placeholder: shippedPriceFor(item) },
      // What a ranged weapon shoots (ammo.js): a kind to pick, or the name of the GM's own ammo.
      ammo: item.type === "weapon" && s.attackType === "ranged" ? ammoField(item) : null,
      // A claw, bite or touch (natural.js): ticked as it reads, the bestiary's mark for a blank copy of its attacks.
      natural: item.type === "weapon" && isNatural(item),
      // A two-handed weapon that strikes in melee may be swung in one hand for less damage (weapons.js; the Longsword d6).
      oneHandBox: item.type === "weapon" && (Number(s.hands) || 1) >= 2 && s.attackType !== "ranged",
      // A ranged attack rolls WIS, or DEX under the Homebrew rule; the GM's To hit and Damage boxes while that rule is
      // on, which only a GM fills (edit-gates.js drops a player's write).
      rangedShort: L(`KNAVERY.AbilityShort.${rangedAbility()}`),
      weaponMods: item.type === "weapon" && weaponMods() ? { gm: game.user.isGM } : null,
      // A transport's Capacity, Crew and Speed are the GM's (user ruling 2026-12-13): disabled for the rest, so a row
      // waiting for its Lead out keeps what it was bought with (edit-gates.js drops them from any other path).
      transportLocked: item.type === "transport" && !mayEditTransport(),
      // Gear on an animal, a vehicle or a pile is carried, never wielded or worn: no Equipped box, but one still worn
      // from before shows, to take it off (review #5; KnaveryItem._preUpdate refuses the rest).
      canEquip: !(isTransport(item.parent) || isPile(item.parent)) || s.equipped === true,
      featureTypes: FEATURE_TYPES.map((t) => ({ value: t, label: L(`KNAVERY.FeatureType.${t}`) })),
      features: (s.features ?? []).map((f, i) => ({ ...f, index: i })),
      startingItems: (s.startingItems ?? []).map((entry, i) => ({
        // strict: false — an entry naming an item embedded in a compendium actor
        // cannot be read synchronously, and a throw here would lock the sheet shut.
        index: i, entry, label: entry.includes(".") ? (fromUuidSync(entry, { strict: false })?.name ?? entry) : entry,
      })),
      effects: item.effects.map((e) => ({ id: e.id, name: e.name, img: e.img, disabled: e.disabled })),
      quality: this.#qualityContext(),
      // A Broken item that Repair mends for free (Knave 2e attacks, or gear without quality).
      freeRepair: this.isEditable && canRepair(item) && !repairsByQuality(item),
      // Post to chat, in the header: the item's owner or a GM, never a reader.
      canPost: item.isOwner,
      enrichedDescription: await enrichForSheet(s.description ?? "", { relativeTo: item, secrets: item.isOwner }),
    });
    return context;
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    // Starting items: type a name, or drop an Item onto the list.
    const input = this.element.querySelector(".starting-item-input");
    input?.addEventListener("keydown", async (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      const v = input.value.trim();
      if (!v) return;
      await this.item.update({ "system.startingItems": [...this.item.system.startingItems, v] });
    });
    const drop = this.element.querySelector(".starting-items");
    drop?.addEventListener("dragover", (e) => e.preventDefault());
    drop?.addEventListener("drop", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const data = TextEditor.getDragEventData(e);
      if (data?.type !== "Item" || !this.isEditable) return;
      // An item inside a compendium actor cannot be granted from its uuid later.
      const parsed = foundry.utils.parseUuid(data.uuid ?? "");
      if (parsed?.collection instanceof foundry.documents.collections.CompendiumCollection && parsed.embedded?.length) {
        return ui.notifications.warn("KNAVERY.Notify.EmbeddedStartingItem", { localize: true });
      }
      await this.item.update({ "system.startingItems": [...this.item.system.startingItems, data.uuid] });
    });
  }

  /** Knave 1e quality (p4), for a weapon or armor under the 1e attack rule; else null. */
  #qualityContext() {
    const item = this.item;
    if (!usesQuality() || !hasQuality(item)) return null;
    const q = qualityOf(item);
    const cost = repairCost(item);
    return {
      ...q, maxInput: item.system.qualityMax ?? "", fallback: defaultQualityMax(item.type, item.system),
      cost, canRepair: q.value < q.max && this.isEditable,
      repairLabel: game.i18n.format("KNAVERY.Quality.Repair", { cost }),
    };
  }

  /** Feature rows are an array: rebuild it from the flat form keys on submit. */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    // Quality is shown as what is left; it is stored as the points lost (system.wear).
    const left = data.kn?.quality;
    delete data.kn;
    if (left !== undefined && left !== null && hasQuality(this.item)) {
      const sys = { ...this.item.system.toObject(), ...(data.system ?? {}) };
      const max = sys.qualityMax ?? defaultQualityMax(this.item.type, sys);
      const value = Math.max(0, Math.min(max, Math.floor(Number(left) || 0)));
      foundry.utils.setProperty(data, "system.wear", max - value);
    }
    // The Ammo field shows a kind's name; it stores the kind's key (review #4), or the GM's own ammo as typed.
    if (typeof data.system?.ammoType === "string") data.system.ammoType = ammoStored(data.system.ammoType);
    // Price for: blank (core's form reads an empty number box as null), or anything under 1, stores null, never 0.
    if (data.system && "priceFor" in data.system) {
      const n = Math.floor(Number(data.system.priceFor));
      data.system.priceFor = n >= 1 ? n : null;
    }
    const f = data.system?.features;
    if (f && !Array.isArray(f)) data.system.features = Object.keys(f).sort((a, b) => a - b).map((k) => f[k]);
    return data;
  }

  static async #onEditImage() {
    if (!this.isEditable) return;
    await pickArt({
      current: this.item.img, title: this.item.name, kind: "item",
      onPick: (src) => this.item.update({ img: src }),
    });
  }

  static async #onAddFeature() {
    const features = [...(this.item.system.features ?? []).map((f) => ({ ...f }))];
    features.push({ key: `feature${features.length + 1}`, label: L("KNAVERY.NewFeature"), type: "text", initial: "", max: 0, hint: "" });
    await this.item.update({ "system.features": features });
  }

  static async #onRemoveFeature(_e, target) {
    const i = Number(target.dataset.index);
    const features = (this.item.system.features ?? []).map((f) => ({ ...f })).filter((_, j) => j !== i);
    await this.item.update({ "system.features": features });
  }

  static async #onRemoveStartingItem(_e, target) {
    const i = Number(target.dataset.index);
    await this.item.update({ "system.startingItems": this.item.system.startingItems.filter((_, j) => j !== i) });
  }

  static async #onCreateEffect() {
    const [effect] = await this.item.createEmbeddedDocuments("ActiveEffect", [{
      name: L("KNAVERY.NewEffect"), img: this.item.img, transfer: true,
    }]);
    effect?.sheet.render(true);
  }

  static #onEditEffect(_e, target) {
    this.item.effects.get(target.closest("[data-effect-id]").dataset.effectId)?.sheet.render(true);
  }

  static async #onDeleteEffect(_e, target) {
    await this.item.effects.get(target.closest("[data-effect-id]").dataset.effectId)?.delete();
  }

  static async #onRepair() {
    if (this.isEditable) await repairAny(this.item);
  }

  /** Post to chat: this item's card (rolls.js). */
  static async #onShowChat() {
    if (this.item.isOwner) await postItemCard(this.item);
  }

  static async #onToggleEffect(_e, target) {
    const e = this.item.effects.get(target.closest("[data-effect-id]").dataset.effectId);
    await e?.update({ disabled: !e.disabled });
  }
}
