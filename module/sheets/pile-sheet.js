/**
 * An item pile's sheet (dropped.js, 2026-12-20): Dropped Items, or a heap the GM made by hand. Its things only, grouped
 * by the scene each was dropped in (Vaults of Varn's container sheet), each with Take for an owner (on Dropped Items,
 * everyone), Edit for anyone (read-only for a player, KnaveryItemSheet) and Delete for the GM. A thing dragged out onto
 * the user's own sheet moves (the actor sheet's `_onDropItem`); one dragged in from an actor they own is a Drop.
 */
import { FLAG_SCOPE, SYS_PATH } from "../config.js";
import { DROPPED_FLAG, dropItem, isDroppedItems, takeItem } from "../dropped.js";
import { F, L } from "../i18n.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

export class KnaveryPileSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["knavery", "sheet", "actor", "kn-pile-sheet"],
    position: { width: 460, height: 520 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      pileTake: KnaveryPileSheet.#onTake,
      pileEdit: KnaveryPileSheet.#onEdit,
      pileDelete: KnaveryPileSheet.#onDelete,
    },
  };

  static PARTS = {
    sheet: { template: `${SYS_PATH}/templates/actor/pile-sheet.html`, scrollable: [".kn-pile-groups"] },
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.actor;
    const isGM = game.user.isGM;
    const groups = new Map();
    for (const item of [...actor.items].sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang))) {
      const record = item.getFlag(FLAG_SCOPE, DROPPED_FLAG) ?? null;
      const sceneId = record?.scene ?? null;
      const scene = sceneId ? game.scenes.get(sceneId) : null;
      // "No scene" for a thing dropped with none active (or put here by the GM), its own group for a scene since deleted.
      const key = scene ? scene.id : (sceneId ? "gone" : "none");
      if (!groups.has(key)) {
        groups.set(key, {
          // A player sees the scene as the navigation names it, the GM by its own name.
          name: scene ? ((!isGM && scene.navName) || scene.name) : L(sceneId ? "KNAVERY.Dropped.GoneScene" : "KNAVERY.Dropped.NoScene"),
          order: scene ? 0 : (sceneId ? 1 : 2),
          active: !!scene?.active,
          items: [],
        });
      }
      const qty = item.system.quantity ?? 1;
      groups.get(key).items.push({
        id: item.id,
        img: item.img,
        name: item.name,
        qty: qty > 1 ? qty : null,
        by: record?.by ? F("KNAVERY.Dropped.By", { name: record.by }) : "",
      });
    }
    // The active scene's group first, then the others by name, "A scene no longer here" and "No scene" last.
    const sorted = [...groups.values()].sort((a, b) => (b.active - a.active) || (a.order - b.order)
      || a.name.localeCompare(b.name, game.i18n.lang));
    return Object.assign(context, {
      actor,
      isGM,
      isDropped: isDroppedItems(actor),
      canTake: actor.isOwner,
      groups: sorted,
      empty: !actor.items.size,
    });
  }

  /** The row's item, or null. */
  #itemFrom(target) {
    return this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId) ?? null;
  }

  static async #onTake(_event, target) {
    const item = this.#itemFrom(target);
    if (item && this.actor.isOwner) await takeItem(item);
  }

  static #onEdit(_event, target) {
    this.#itemFrom(target)?.sheet.render({ force: true });
  }

  /** The GM's only: the template draws it for the GM, and it is refused here for anyone else. */
  static async #onDelete(_event, target) {
    const item = this.#itemFrom(target);
    if (!item || !game.user.isGM) return;
    const ok = await foundry.applications.api.DialogV2.confirm({
      classes: ["knavery"],
      window: { title: L("KNAVERY.DeleteItem") },
      content: `<p>${F("KNAVERY.DeleteItemConfirm", { name: foundry.utils.escapeHTML(item.name) })}</p>`,
    });
    if (ok && this.actor.items.has(item.id)) await item.delete();
  }

  /** An owner drags a thing out; anyone who may drop drags one in. */
  _canDragStart() { return this.actor.isOwner; }
  _canDragDrop() { return this.actor.isOwner; }

  /**
   * A drop onto the pile: from an actor the user owns, a Drop (stamped with the scene, a line in chat); anything else
   * (a compendium's, the sidebar's) only from the GM. A thing already here only sorts.
   */
  async _onDropItem(event, item) {
    if (!this.actor.isOwner) return null;
    if (item.parent === this.actor) return super._onDropItem(event, item);
    if (item.parent instanceof Actor && !item.parent.pack) return dropItem(item, { pile: this.actor });
    if (!game.user.isGM) {
      ui.notifications.warn("KNAVERY.Dropped.GmOnly", { localize: true });
      return null;
    }
    return super._onDropItem(event, item);
  }
}
