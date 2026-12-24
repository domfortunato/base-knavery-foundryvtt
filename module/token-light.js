/**
 * Lit lights shine on tokens (user, 2026-12-20): a character or NPC carrying a lit torch, candle or lantern lights its
 * tokens on every scene, at any time of day (the user's answer), while the world setting `token-light` is on (Configure
 * General, on by default). A torch reaches 40 feet, a candle or lantern 20 (config.js LIGHT_REACH).
 *
 * Nothing is written to a token. Core v14 already lays an actor's Active Effect changes keyed `token.*` over its tokens
 * while they are prepared (client/documents/actor.mjs applyActiveEffects keeps them in `tokenActiveEffectChanges`;
 * client/documents/token.mjs applyActiveEffects applies them), and this rides the same route:
 *   - KnaveryActor.applyActiveEffects("final") works out the light it carries (`burningLight`) as `carriedLight`, and
 *     while there is one it adds a marker change (LIGHT_MARK, no token field) to `tokenActiveEffectChanges.final`.
 *     Core redraws an actor's tokens for an item change only while that list holds something or the tokens had
 *     overrides (token.mjs _onRelatedUpdate), so the marker is what makes a light lit from nothing show at once.
 *   - KnaveryTokenDocument (CONFIG.Token.documentClass) lays the light over the token's own on "final", through core's
 *     ActiveEffect.applyChange, into its prepared data and `overrides`, never its source.
 * So every client draws it from the items it already holds (no socket, no write, Observers see it), a token dropped
 * later shines at once, Token Config shows and saves only the token's own light (its form binds `source.light`), and
 * putting the light out, or the setting off, shows the token's own light again. The token's own light (Token Config,
 * or a magic item's Active Effect) wins when it reaches as far or further, and a darkness source is always kept.
 *
 * Who shines: characters and NPCs, never an animal or vehicle (transport.js: it carries gear and does not use it). A
 * broken light gives none, an emptied stack none; one in a wounded (Unusable) slot still does. The rail's flame and the
 * Party page use the same test (`givesLight`), whatever the setting. A light that arrives on an actor arrives unlit
 * (KnaveryItem._preCreate). Lantern shutters, candles blown out at a run and the dark's penalties are not built.
 */
import { LIGHT_REACH } from "./config.js";
import { isDutyGM } from "./duty.js";
import { isKind } from "./keys.js";
import { setting } from "./rules.js";
import { isTransport } from "./transport.js";

/** Light sources: a torch, candle or lantern (keys.js kinds). Only torches (documents/actor.js isTorch) burn out on a 3. */
export const isLight = (item) => ["torch", "candle", "lantern"].some((k) => isKind(item, k));

/** The kinds of light, furthest-reaching first; a tie goes to the earlier (a lantern before a candle: it holds steady). */
const KINDS = ["torch", "lantern", "candle"];
const kindOfLight = (item) => KINDS.find((k) => isKind(item, k)) ?? null;

/**
 * The marker change the actor adds to `tokenActiveEffectChanges.final` while it carries a light. Its key is no token
 * field (token.mjs skips a key no targetable key starts), so core applies nothing for it.
 */
export const LIGHT_MARK = "knavery.carriedLight";

/**
 * Whether `item` gives `actor` light now: a lit torch, candle or lantern of a character's or NPC's, never an animal's
 * or vehicle's, nor a broken one. The one test the tokens, the rail's flame and the Party page share (the row's Lit tag
 * shows the item's own state, so a light that gives none can still be put out). A lit torch or candle at ×0 still
 * shines: lighting took the burning one off the count (lights.js; user, 2026-12-21). A lantern is not used up, so ×0
 * is no lantern at all, and gives none.
 */
export const givesLight = (actor, item) => (actor?.type === "character" || actor?.type === "npc") && !isTransport(actor)
  && isLight(item) && item.system?.lit === true && !item.system.broken
  && (!isKind(item, "lantern") || (item.system.quantity ?? 1) > 0);

/**
 * The light an actor's tokens show: among its own items that give light, the one that reaches furthest, or null (the
 * setting off, or none lit). Read while the actor is prepared, so the setting through rules.js `setting`.
 * @returns {{kind: string, item: Item}|null}
 */
export const burningLight = (actor) => {
  if (setting("token-light", true) !== true || !actor?.items) return null;
  let best = null;
  for (const item of actor.items) {
    if (!givesLight(actor, item)) continue;
    const kind = kindOfLight(item);
    if (!LIGHT_REACH[kind]) continue;
    const further = !best || LIGHT_REACH[kind].dim > LIGHT_REACH[best.kind].dim
      || (LIGHT_REACH[kind].dim === LIGHT_REACH[best.kind].dim && KINDS.indexOf(kind) < KINDS.indexOf(best.kind));
    if (further) best = { kind, item };
  }
  return best;
};

/** Feet in each scene unit a GM may type (lower case, a trailing dot dropped). */
const PER_FOOT = [
  [["ft", "feet", "foot", "'", "′"], 1],
  [["m", "meter", "meters", "metre", "metres"], 0.3],
  [["yd", "yard", "yards"], 1 / 3],
  [["mi", "mile", "miles"], 1 / 5280],
  [["km", "kilometer", "kilometers", "kilometre", "kilometres"], 0.0003],
];

/**
 * A distance in feet, in a scene's own units (a light's radius is in them): feet, metres (a 5-foot square is 1.5 m),
 * yards, miles or kilometres; any other unit counts a grid space as 5 feet. Without a scene, the system's grid.
 * Rounded to 0.01, the light field's step.
 */
export const feetToUnits = (scene, feet) => {
  const grid = scene?.grid ?? game.system?.grid ?? {};
  const unit = String(grid.units ?? "").trim().toLowerCase().replace(/\.$/, "");
  const factor = PER_FOOT.find(([names]) => names.includes(unit))?.[1];
  const units = factor === undefined ? (feet / 5) * (Number(grid.distance) || 5) : feet * factor;
  return Math.round(units * 100) / 100;
};

/**
 * Each kind's look, this project's own choice (neither book gives one): warm colours; a torch flickers with Foundry's
 * torch animation, a candle gently, a lantern holds steady behind its glass. Every field of the light is set, so none of
 * the token's own look bleeds in; it glows at any darkness, daylight included (the user's answer).
 */
const LOOK = {
  negative: false, priority: 0, angle: 360, coloration: 1, attenuation: 0.5, luminosity: 0.5, saturation: 0,
  contrast: 0, shadows: 0, "darkness.min": 0, "darkness.max": 1, "animation.reverse": false,
};
export const LIGHT_LOOK = {
  torch: { ...LOOK, color: "#ff9c40", alpha: 0.35, "animation.type": "torch", "animation.speed": 3, "animation.intensity": 3 },
  candle: { ...LOOK, color: "#ffc070", alpha: 0.25, "animation.type": "flame", "animation.speed": 2, "animation.intensity": 2 },
  lantern: { ...LOOK, color: "#ffd27f", alpha: 0.25, "animation.type": null, "animation.speed": 5, "animation.intensity": 5 },
};

/**
 * Lay the carried light over a prepared token, unless its own light shines at the scene's darkness and reaches as far
 * or is a darkness source. An own light switched off at this darkness (Token Config's darkness range) never hides the
 * carried one; a scene's darkness change prepares its light carriers again (`registerTokenLight`), so the choice follows
 * day and night.
 */
const layCarriedLight = (token) => {
  const kind = token.actor?.carriedLight?.kind;
  const reach = LIGHT_REACH[kind];
  if (!reach) return;
  const scene = token.parent;
  const dim = feetToUnits(scene, reach.dim);
  // Its own light, with any Active Effect already applied by core.
  const own = token.light;
  const ownReach = Math.max(own.dim ?? 0, own.bright ?? 0);
  const darkness = scene?.environment?.darknessLevel ?? 0;
  const ownShines = ownReach > 0 && darkness >= (own.darkness?.min ?? 0) && darkness <= (own.darkness?.max ?? 1);
  if (!(dim > 0) || (ownShines && (ownReach >= dim || own.negative))) return;
  const values = { ...LIGHT_LOOK[kind], dim, bright: feetToUnits(scene, reach.bright) };
  const AE = foundry.documents.ActiveEffect.implementation;
  const overrides = {};
  for (const [key, value] of Object.entries(values)) {
    // A null (a lantern's steady animation) has nothing to cast, and 14.368's cast made it the string "null" (the
    // fleet's 14.368 row): written as it is, prepared data only.
    if (value === null) {
      foundry.utils.setProperty(token, `light.${key}`, null);
      overrides[`light.${key}`] = null;
      continue;
    }
    // Core's casting and validation, as for an effect's override; it writes the prepared value, never the source.
    const result = AE.applyChange(token, { key: `light.${key}`, value, type: "override", phase: "final", priority: 0 });
    if (foundry.utils.isPlainObject(result)) Object.assign(overrides, result);
  }
  // Into `overrides` as core keeps its own, so the redraw (token.mjs _renderActiveEffectChanges) sees the change.
  foundry.utils.mergeObject(token.overrides, foundry.utils.expandObject(overrides));
};

/** Tokens that show the light their actor carries. */
export class KnaveryTokenDocument extends foundry.documents.TokenDocument {
  /** @inheritDoc */
  applyActiveEffects(phase) {
    super.applyActiveEffects(phase);
    if (phase === "final") layCarriedLight(this);
  }

  /**
   * An unlinked token's actor is built lazily (a page loaded again), during a preparation: core keeps `_priorOverrides`
   * from before it, with none of the actor's token changes, so the first change after it was compared with nothing and
   * its redraw skipped (a hireling token's burnt-out torch stayed lit on that page; probe part 45). What is drawn is the
   * state just built, so that is the prior one, as core leaves it after any related update (token.mjs _onRelatedUpdate).
   * @inheritDoc
   */
  _onDeltaMaterialized() {
    super._onDeltaMaterialized();
    if (!this.actorLink) this._priorOverrides = this.overrides;
  }

  /** Prepare again and redraw what changed, as core does after its actor changes (the setting turned on or off). */
  refreshCarriedLight() {
    if (this.actor) this._onRelatedUpdate({}, {});
  }
}

/** Every scene's tokens prepared and drawn again (after `reprepareActors`, settings.js). Every client, no writes. */
export const refreshTokens = () => {
  for (const scene of game.scenes) for (const token of scene.tokens) token.refreshCarriedLight?.();
};

/**
 * At init: the token class, and a scene's darkness change followed. Core only animates the canvas then and prepares no
 * token (client/documents/scene.mjs), so a token whose own light shines only at some darkness kept the old choice
 * between it and the carried one until it next changed (review #5). Every client, no writes.
 */
export const registerTokenLight = () => {
  CONFIG.Token.documentClass = KnaveryTokenDocument;
  Hooks.on("updateScene", (scene, changed) => {
    if (!foundry.utils.hasProperty(changed, "environment.darknessLevel")) return;
    for (const token of scene.tokens) if (token.actor?.carriedLight) token.refreshCarriedLight?.();
  });
};

/**
 * At ready: a module that set its own token class after the system's leaves every token dark with nothing said. The
 * console says so on every client, and the duty GM is warned once, while the setting is on. Returns whether the class
 * is ours (or built on it).
 */
export const checkTokenClass = () => {
  const cls = CONFIG.Token.documentClass;
  if (cls === KnaveryTokenDocument || cls?.prototype instanceof KnaveryTokenDocument) return true;
  if (setting("token-light", true) !== true) return false;
  console.warn("Base Knavery | Another token class replaced the system's: lit lights cannot shine on tokens.");
  if (game.user.isGM && isDutyGM()) ui.notifications.warn("KNAVERY.TokenLight.ClassReplaced", { localize: true });
  return false;
};
