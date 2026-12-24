/**
 * Levelling up: +1 to three different abilities (chosen or random, max 10),
 * then max HP grows by the GM's rule (setting `level-hp-rule`):
 *   reroll      Knave 2e: reroll one d6 per level; not higher, +1.
 *   add1d6      add one d6.
 *   rerollBest  reroll, and keep the higher of the roll and the old max.
 *   knave1e     Knave 1e: roll one d8 per level; below the old max, +1.
 * Under the two d6 reroll rules the first die is the first-level formula
 * (setting `first-level-hp`: 1d6, 1d4+2 or 1d8).
 *
 * The Random button raises three different abilities at random.
 *
 * The sheet offers Level Up (the title-bar arrow and the Growth button) once the
 * character's XP has reached the next level, Char Gen Mode on or off (user, 2026-12-12;
 * before, it needed Char Gen Mode on); a player's only while the GM allows the creation tools.
 */
import {
  ABILITIES, ABILITY_MAX, CREATION_POINTS, FLAG_SCOPE, LEVEL_UP_ABILITIES, LOWEST_DIE_MAX, MAX_LEVEL, SYS_PATH,
} from "./config.js";
import { creationAbilities, rule, takeFiveHp } from "./rules.js";
import { currentMessageMode } from "./rolls.js";
import { F, L, listOf } from "./i18n.js";

/**
 * What a character of `level` may have in its abilities by the rules (Char
 * Gen Mode holds every sheet to it, GM's too; user ruling 2026-11-14): 3
 * points at level 1 and +1 to three different abilities a level, so no score
 * above level + 2. Knave 1e's creation rolls each score as the
 * lowest of 3d6 (p1), so no total holds there, and a score is at most 6 + a point a level.
 */
export const abilityBudget = (level) => {
  const l = Math.max(1, Math.min(MAX_LEVEL, Number(level) || 1));
  if (creationAbilities() === "lowest") return { level: l, total: null, cap: Math.min(ABILITY_MAX, LOWEST_DIE_MAX + l - 1) };
  return {
    level: l,
    total: CREATION_POINTS + LEVEL_UP_ABILITIES * (l - 1),
    cap: Math.min(ABILITY_MAX, CREATION_POINTS + l - 1),
  };
};

/**
 * Whether a spread of scores can come of the rules (user, 2026-12-23, after a level-2 knave was made with INT 4 and
 * WIS 2): Knave 2e p4 lets the first level's 3 points stack ("More than 1 point can be placed in the same score"), and
 * p6 then adds 1 to three DIFFERENT scores a level. With n levels above the first, every point past n in a score is a
 * first-level point, so those excesses total at most 3, and the scores total 3 + 3n (at most that while `partial`,
 * Char Gen Mode's edits on the way). Knave 1e's rolled scores hold no total: always true there.
 */
export const spreadReachable = (values, level, { partial = false } = {}) => {
  if (creationAbilities() === "lowest") return true;
  const n = Math.max(1, Math.min(MAX_LEVEL, Number(level) || 1)) - 1;
  const v = ABILITIES.map((k) => Math.max(0, Math.trunc(Number(values?.[k]) || 0)));
  const total = v.reduce((t, x) => t + x, 0);
  const full = CREATION_POINTS + LEVEL_UP_ABILITIES * n;
  const stacked = v.reduce((t, x) => t + Math.max(0, x - n), 0);
  return (partial ? total <= full : total === full) && stacked <= CREATION_POINTS && v.every((x) => x <= ABILITY_MAX);
};

/** Three different abilities still under the cap, at random. */
export const randomAbilityPicks = (values) => {
  const open = ABILITIES.filter((k) => (values[k] ?? 0) < ABILITY_MAX);
  const picks = [];
  while (picks.length < LEVEL_UP_ABILITIES && open.length) {
    picks.push(...open.splice(Math.floor(Math.random() * open.length), 1));
  }
  return picks;
};

const hpRule = () => rule("level-hp-rule");
/** The first-level HP formula: 1d6, 1d4+2 or 1d8. */
export const firstLevelHpFormula = () => ({ "1d4+2": "1d4 + 2", "1d8": "1d8" })[rule("first-level-hp")] ?? "1d6";
/**
 * The reroll formula for `level`: under Knave 1e, one d8 per level; otherwise
 * the first-level formula plus a d6 for each level after the first.
 */
export const levelHpFormula = (level) => {
  if (hpRule() === "knave1e") return `${level}d8`;
  return level > 1 ? `${firstLevelHpFormula()} + ${level - 1}d6` : firstLevelHpFormula();
};

/**
 * What a level's HP roll of `rolled` does to the max, by the GM's rule: {max, rolled, note, took?}. The arithmetic
 * alone, no dice: the character builder's Create recomputes a player's rolled steps through it (character-builder.js).
 * Take 5 hit points (user, 2026-12-22) replaces the edition's rule while on: +5 taken (`take5`), or +1d6 rolled.
 */
export const applyHpStep = (level, oldMax, rolled, { take5 = false } = {}) => {
  const hpMode = hpRule();
  if (takeFiveHp()) {
    if (take5) return { max: oldMax + 5, rolled: 5, took: true, note: F("KNAVERY.LevelUpHpTook", { max: oldMax + 5 }) };
    return { max: oldMax + rolled, rolled, note: F("KNAVERY.LevelUpHpAdded", { rolled, max: oldMax + rolled }) };
  }
  if (hpMode === "add1d6") {
    return { max: oldMax + rolled, rolled, note: F("KNAVERY.LevelUpHpAdded", { rolled, max: oldMax + rolled }) };
  }
  if (hpMode === "knave1e") {
    // Knave 1e: only a result below the previous maximum gives that maximum + 1.
    const lower = rolled < oldMax;
    const max = lower ? oldMax + 1 : rolled;
    return { max, rolled, note: lower ? F("KNAVERY.LevelUpHpKeptLower", { rolled, max }) : F("KNAVERY.LevelUpHpNew", { max }) };
  }
  const higher = rolled > oldMax;
  const max = higher ? rolled : (hpMode === "rerollBest" ? oldMax : oldMax + 1);
  const note = higher ? F("KNAVERY.LevelUpHpNew", { max })
    : F(hpMode === "rerollBest" ? "KNAVERY.LevelUpHpKeptBest" : "KNAVERY.LevelUpHpKept", { rolled, max });
  return { max, rolled, note };
};

/** What a level's HP roll can come to, for checking a step a player's builder sent: {min, max}. */
export const hpStepBounds = (level, { take5 = false } = {}) => {
  const first = { "1d4 + 2": [3, 6], "1d8": [1, 8] }[firstLevelHpFormula()] ?? [1, 6];
  if (takeFiveHp()) return take5 ? { min: 5, max: 5 } : { min: 1, max: 6 };
  if (level <= 1) return { min: first[0], max: first[1] };
  const hpMode = hpRule();
  if (hpMode === "add1d6") return { min: 1, max: 6 };
  if (hpMode === "knave1e") return { min: level, max: 8 * level };
  return { min: first[0] + level - 1, max: first[1] + 6 * (level - 1) };
};

/**
 * Max HP for reaching `level` from `oldMax`, by the GM's rule: {max, rolled, roll, note, took?}.
 * Take 5 hit points (user, 2026-12-22) replaces the edition's rule while on: +5 taken (`take5`), or +1d6 rolled.
 */
export const rollLevelHp = async (level, oldMax, { take5 = false } = {}) => {
  if (takeFiveHp() && take5) return { ...applyHpStep(level, oldMax, 5, { take5: true }), roll: null };
  const formula = takeFiveHp() || hpRule() === "add1d6" ? "1d6" : levelHpFormula(level);
  const roll = await new Roll(formula).evaluate();
  return { ...applyHpStep(level, oldMax, roll.total), roll };
};

/** The first level's HP die: a d6 under Take 5 hit points, whatever the first-level rule says (the option replaces it). */
export const firstHpDie = () => (takeFiveHp() ? "1d6" : firstLevelHpFormula());

/**
 * Max HP for a character of `level`, rolled the generator's way: the first-level die, then each level by the GM's
 * rule. Returns the max, the rolls, one line per level (`notes`), and `steps`, each level's {level, rolled, max, line,
 * took?} (the character builder's HP section, whose rolled values ride a player's request).
 */
export const rollHpForLevel = async (level, { take5 = false } = {}) => {
  const rolls = [];
  const steps = [];
  let max;
  if (takeFiveHp() && take5) {
    max = 5;
    steps.push({ level: 1, rolled: 5, took: true, max, line: F("KNAVERY.Gen.HpTook", { level: 1, max }) });
  } else {
    const first = await new Roll(firstHpDie()).evaluate();
    max = first.total;
    rolls.push(first);
    steps.push({ level: 1, rolled: max, max, line: F("KNAVERY.Gen.HpRoll", { level: 1, rolled: max, max }) });
  }
  for (let l = 2; l <= level; l++) {
    const hp = await rollLevelHp(l, max, { take5 });
    if (hp.roll) rolls.push(hp.roll);
    // The step's own note says what the rule did with the roll (user, 2026-12-22: "HP roll 5,
    // max 7" read as nonsense under the keep-or-+1 rules).
    steps.push({ level: l, rolled: hp.rolled, took: hp.took, max: hp.max, line: F("KNAVERY.Gen.HpLevel", { level: l, hp: hp.note }) });
    max = hp.max;
  }
  return { max, rolls, notes: steps.map((s) => s.line), steps };
};

/** One sentence: how max HP will change on reaching `level` from `max`. */
export const hpRuleHint = (level, max) => {
  const hpMode = hpRule();
  if (takeFiveHp()) return F("KNAVERY.HpHint.TakeFive", { max });
  if (hpMode === "add1d6") return F("KNAVERY.HpHint.Add", { max });
  if (hpMode === "knave1e") return F("KNAVERY.HpHint.Knave1e", { formula: levelHpFormula(level), max, next: max + 1 });
  return F(hpMode === "rerollBest" ? "KNAVERY.HpHint.Best" : "KNAVERY.HpHint.Reroll", { formula: levelHpFormula(level), max, next: max + 1 });
};

/**
 * Apply one level to an actor. `picks` are the abilities to raise; omitted
 * means random. Posts a chat card and returns the new level.
 */
export const applyLevelUp = async (actor, picks = null, { take5 = false } = {}) => {
  // The stored values, not the ones Active Effects modify: what is written back
  // must not fold a career's bonus into the character for good.
  const s = actor._source.system;
  if (s.level >= MAX_LEVEL) return null;
  const values = Object.fromEntries(ABILITIES.map((k) => [k, s.abilities[k].value]));
  const chosen = (picks?.length ? picks : randomAbilityPicks(values)).slice(0, LEVEL_UP_ABILITIES);
  const level = s.level + 1;
  const hp = await rollLevelHp(level, s.hp.max, { take5 });
  const update = { "system.level": level, "system.hp.max": hp.max, "system.hp.value": s.hp.value + Math.max(0, hp.max - s.hp.max) };
  for (const k of chosen) update[`system.abilities.${k}.value`] = Math.min(ABILITY_MAX, values[k] + 1);
  await actor.update(update, { knLogAction: "KNAVERY.LevelUp", knLevelUp: true });
  const content = await foundry.applications.handlebars.renderTemplate(`${SYS_PATH}/templates/chat/level-up-card.html`, {
    name: actor.name,
    level,
    title: L(`KNAVERY.LevelTitle.${level}`),
    abilities: listOf(chosen.map((k) => L(`KNAVERY.AbilityShort.${k}`))),
    hpNote: hp.note,
    // Took 5: nothing was rolled.
    rollHtml: hp.roll ? await hp.roll.render() : "",
  });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }), content, rolls: hp.roll ? [hp.roll] : [],
    flags: { [FLAG_SCOPE]: { levelUp: level } },
  }, { messageMode: currentMessageMode() });
  return level;
};

/** Actors whose Level Up window is open: one at a time, so one level's XP gives one level (review #4). */
const levelling = new Set();

/** The Level Up dialog: pick three abilities or let the dice choose. */
export const openLevelUp = async (actor) => {
  if (levelling.has(actor.uuid)) return undefined;
  levelling.add(actor.uuid);
  try {
    return await levelUpWindow(actor);
  } finally {
    levelling.delete(actor.uuid);
  }
};

const levelUpWindow = async (actor) => {
  const s = actor.system;
  if (!s.canLevelUp) return ui.notifications.warn("KNAVERY.Notify.NotEnoughXp", { localize: true });
  const rows = ABILITIES.map((k) => {
    const v = s.abilities[k].value;
    const capped = v >= ABILITY_MAX;
    return `<label class="kn-levelup-ability${capped ? " capped" : ""}"><input type="checkbox" name="pick" value="${k}"${capped ? " disabled" : ""} />`
      + ` <strong>${L(`KNAVERY.AbilityShort.${k}`)}</strong> ${v} → ${Math.min(ABILITY_MAX, v + 1)}</label>`;
  }).join("");
  // Take 5 hit points (user, 2026-12-22): the player takes the 5 or chances the 1d6, above the HP hint.
  const hpRow = takeFiveHp()
    ? `<div class="kn-levelup-hp"><strong>${L("KNAVERY.HpChoice")}:</strong>`
      + ` <label><input type="radio" name="hp" value="take5" checked /> ${L("KNAVERY.HpTakeFive")}</label>`
      + ` <label><input type="radio" name="hp" value="roll" /> ${L("KNAVERY.HpRollD6")}</label></div>`
    : "";
  const content = `<div class="kn-levelup"><p>${F("KNAVERY.LevelUpBody", { level: s.level + 1, n: LEVEL_UP_ABILITIES })}</p>`
    + `<div class="kn-levelup-grid">${rows}</div>${hpRow}<p class="hint">${hpRuleHint(s.level + 1, actor._source.system.hp.max)}</p></div>`;
  const picks = await foundry.applications.api.DialogV2.wait({
    window: { title: F("KNAVERY.LevelUpTitle", { name: actor.name }), icon: "fas fa-angles-up" },
    classes: ["knavery"],
    position: { width: 420 },
    content,
    render: (_e, dialog) => {
      const boxes = [...dialog.element.querySelectorAll('input[name="pick"]')];
      // Each label says what a click does, as the builder's level rows do (user, 2026-12-24): on the label, since a
      // box goes disabled once three are ticked.
      const sync = () => {
        const n = boxes.filter((b) => b.checked).length;
        for (const b of boxes) {
          const label = b.closest(".kn-levelup-ability");
          const name = L(`KNAVERY.Ability.${b.value}`);
          const capped = label.classList.contains("capped");
          if (!b.checked && !capped) b.disabled = n >= LEVEL_UP_ABILITIES;
          label.dataset.tooltipText = capped ? F("KNAVERY.Builder.RaiseCapped", { ability: name, max: ABILITY_MAX })
            : b.checked ? F("KNAVERY.Builder.RaiseClear", { ability: name })
            : b.disabled ? F("KNAVERY.Builder.RaiseFull", { level: s.level + 1 })
            : F("KNAVERY.Builder.RaiseAdd", { ability: name });
          if (game.tooltip.element === label) game.tooltip.activate(label);
        }
      };
      boxes.forEach((b) => b.addEventListener("change", sync));
      sync();
    },
    buttons: [
      // A plain button: Enter on a ticked box submits through the first submit
      // button, which must be Level Up, not Random.
      {
        action: "random", type: "button", label: "KNAVERY.LevelUpRandom", icon: "fas fa-dice",
        callback: (_e, button) => ({ random: true, hp: button.form?.elements.hp?.value ?? null }),
      },
      {
        action: "ok", label: "KNAVERY.LevelUp", icon: "fas fa-angles-up", default: true,
        callback: (_e, button) => ({
          random: false,
          hp: button.form.elements.hp?.value ?? null,
          picks: [...button.form.querySelectorAll('input[name="pick"]:checked')].map((b) => b.value),
        }),
      },
    ],
    rejectClose: false,
  });
  if (!picks) return;
  // Nothing ticked is not Random: Random is its own button (user, 2026-12-13, review #4).
  const random = picks.random === true;
  const openCount = ABILITIES.filter((k) => s.abilities[k].value < ABILITY_MAX).length;
  if (!random && (picks.picks?.length ?? 0) < Math.min(LEVEL_UP_ABILITIES, openCount)) {
    return ui.notifications.warn("KNAVERY.Notify.PickThree", { format: { n: LEVEL_UP_ABILITIES } });
  }
  // The XP may have been spent while the window was open.
  if (!actor.system.canLevelUp) return ui.notifications.warn("KNAVERY.Notify.NotEnoughXp", { localize: true });
  await applyLevelUp(actor, random ? null : picks.picks, { take5: takeFiveHp() && picks.hp === "take5" });
};
