/**
 * Who plays an actor, and where the system says so (user, 2026-12-13, done as Pumpkin Coach does):
 * - the Actors sidebar: a star on each actor the viewing player owns by name; the GM sees it on every actor a
 *   player owns so, with the players' names beside it. Ownership only, so a player's star always means "yours";
 * - the dashboard's Party page (gm-dashboard.js partyRows): the players' names on each row;
 * - a sheet's title bar (sheets/actor-sheet.js title): "Alice: Mule" in place of "NPC: Mule".
 * A character's players are the users assigned it, else the players given Owner on it by name (never the default
 * level). An NPC's are its owners by name, else the players of the knave its `system.employer` names (user's answer:
 * a hireling or companion no player owns names its knave's player).
 */
import { F, L, listOf } from "./i18n.js";

const ownerLevel = () => CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;

/** Pure: the players (never a GM) given at least `owner` on this ownership by name, in the users' order. */
export const ownersIn = (ownership, users, owner) => users.filter((u) => !u.isGM && (ownership?.[u.id] ?? 0) >= owner);

/** The players who own `actor` by name. */
export const ownerUsersOf = (actor) => ownersIn(actor?.ownership, game.users.contents, ownerLevel());

/** The knave (a character) an NPC belongs to or works for, else null. */
export const knaveOf = (actor) => {
  if (actor?.type !== "npc") return null;
  const knave = game.actors.get(actor.system?.employer || "");
  return knave?.type === "character" ? knave : null;
};

/** Who plays `actor`: see the header. */
export const playerUsersOf = (actor) => {
  if (!actor) return [];
  if (actor.type === "character") {
    const assigned = game.users.filter((u) => !u.isGM && u.character?.id === actor.id);
    return assigned.length ? assigned : ownerUsersOf(actor);
  }
  const owners = ownerUsersOf(actor);
  if (owners.length) return owners;
  const knave = knaveOf(actor);
  return knave ? playerUsersOf(knave) : [];
};

/** Their names, in the users' order. */
export const playerNamesOf = (actor) => playerUsersOf(actor).map((u) => u.name);

/**
 * Pure: what the sidebar's star says for `viewer` on an actor with this `ownership`: null for no star, [] for a
 * player's own, or the names of the players who own it for a Game Master.
 */
export const starFor = (ownership, users, viewer, owner) => {
  if (!viewer) return null;
  if (!viewer.isGM) return (ownership?.[viewer.id] ?? 0) >= owner ? [] : null;
  const names = ownersIn(ownership, users, owner).map((u) => u.name);
  return names.length ? names : null;
};

/** The stars on one Actors directory's rows, its old ones taken away first (a render may keep rows). */
const markRows = (html) => {
  const root = html instanceof HTMLElement ? html : (html?.[0] ?? null);
  if (!root) return;
  const users = game.users.contents;
  for (const row of root.querySelectorAll("li.directory-item.entry[data-entry-id]")) {
    row.querySelectorAll(":scope > .kn-own-star, :scope > .kn-own-who").forEach((el) => el.remove());
    const actor = game.actors.get(row.dataset.entryId);
    if (!actor) continue;
    const names = starFor(actor.ownership, users, game.user, ownerLevel());
    if (!names) continue;
    const label = names.length ? F("KNAVERY.Sidebar.OwnedBy", { names: listOf(names) }) : L("KNAVERY.Sidebar.OwnedByYou");
    if (names.length) {
      const who = document.createElement("span");
      who.className = "kn-own-who";
      who.textContent = listOf(names);
      row.append(who);
    }
    const star = document.createElement("i");
    star.className = "fa-solid fa-star kn-own-star";
    star.setAttribute("role", "img");
    star.setAttribute("aria-label", label);
    star.dataset.tooltipText = label;
    row.append(star);
  }
};

/** An open actor sheet of this system's (never another window of the actor, such as Configure Ownership). */
const isKnaverySheet = (app) => app.rendered && app.hasFrame && app.document instanceof Actor
  && app.element?.classList.contains("knavery") && app.element.classList.contains("sheet");

/** Every open sheet's title bar set again from its `title`, with no render (a form being typed in stays). */
export const redrawTitles = () => {
  for (const app of foundry.applications.instances.values()) {
    if (!isKnaverySheet(app) || !app.window?.title) continue;
    app.window.title.innerText = String(app.title ?? "").replace(/\s+/g, " ").trim();
  }
};

/**
 * The stars at every Actors directory render. When a player is renamed, changes role or character, or goes, a
 * GM's directory is drawn again and the open sheets take their titles again; so they do when a character's
 * ownership changes (its NPCs name its players). Called once, at init.
 */
export const registerPlayerMarks = () => {
  Hooks.on("renderActorDirectory", (_app, html) => markRows(html));
  const redraw = () => {
    if (game.user?.isGM) ui.actors?.render();
    redrawTitles();
  };
  Hooks.on("updateUser", (_user, changed) => {
    if ("name" in changed || "role" in changed || "character" in changed) redraw();
  });
  Hooks.on("deleteUser", redraw);
  Hooks.on("updateActor", (actor, changed) => {
    if (actor.type === "character" && "ownership" in changed) redrawTitles();
  });
};
