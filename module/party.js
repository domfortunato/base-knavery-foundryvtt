/**
 * The party is the Actors folder "Party" (user, 2026-12-12, after Pumpkin Coach): everyone in it, or in a folder
 * inside it, characters and NPCs alike, is who the dashboard's Party page lists, who the Time page's procedures
 * touch (torches burning out, fatigue, rations, carousing, foraging) and who the XP page awards. The GM benches a
 * knave by dragging them out, and brings a hireling along by dragging it in.
 *
 * The folder is the system's own (flagged), else an Actors folder named Party. The duty GM makes it once per world
 * (setting `party-folder-made`), moving in the characters a player owns that sit in no folder; a folder the GM
 * deletes is not made again by itself (the Party page offers to). A new character is filed into it unless a folder
 * was chosen for it (KnaveryActor._preCreate, `fileInParty`).
 *
 * Players can read each other's characters (Observer, user 2026-12-12): characters made before that, still on the
 * old everyone-Limited default, are raised once per world (setting `pc-observer-stamped`).
 */
import { FLAG_SCOPE, SETTINGS_NS } from "./config.js";
import { isDutyGM } from "./duty.js";

const L = (k) => game.i18n.localize(k);
const isNamed = (f, name) => f.type === "Actor" && f.name.trim().toLowerCase() === String(name).trim().toLowerCase();

/** The Party folder: the system's own, else an Actors folder named Party (in this language, then in English). */
export const partyFolder = () => {
  const folders = game.folders;
  if (!folders) return null;
  return folders.find((f) => f.type === "Actor" && f.getFlag(FLAG_SCOPE, "party"))
    ?? folders.find((f) => isNamed(f, L("KNAVERY.Party.FolderName")))
    ?? folders.find((f) => isNamed(f, "Party")) ?? null;
};

/** Everyone in the Party folder and the folders inside it, characters first, then by name. */
export const partyMembers = () => {
  const folder = partyFolder();
  if (!folder) return [];
  const folders = [folder, ...(folder.getSubfolders?.(true) ?? [])];
  return folders.flatMap((f) => f.contents).filter((a) => a.type === "character" || a.type === "npc")
    .sort((a, b) => (a.type === b.type ? 0 : a.type === "character" ? -1 : 1) || a.name.localeCompare(b.name, game.i18n.lang));
};

/** The characters in the Party folder (the XP page's list). */
export const partyCharacters = () => partyMembers().filter((a) => a.type === "character");

/** Characters a player owns that are outside the Party folder (the Party page offers to move them in). */
export const unfiledCharacters = () => {
  const inParty = new Set(partyMembers().map((a) => a.id));
  return game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner && !inParty.has(a.id));
};

/** Move actors into the Party folder; no change-log card, as a move changes nothing on the sheet. */
export const moveIntoParty = async (actors) => {
  const folder = partyFolder();
  if (!folder || !actors.length) return;
  await Actor.implementation.updateDocuments(actors.map((a) => ({ _id: a.id, folder: folder.id })), { knNoLog: true });
};

/** Make the Party folder (the system's, flagged) and move in the characters a player owns that sit in no folder. */
export const createPartyFolder = async () => {
  const folder = partyFolder() ?? await foundry.utils.getDocumentClass("Folder").create({
    name: L("KNAVERY.Party.FolderName"), type: "Actor", flags: { [FLAG_SCOPE]: { party: true } },
  });
  await moveIntoParty(game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner && !a.folder));
  return folder;
};

/**
 * Where a new character goes: the Party folder, unless a folder was chosen for it or it is bound for a compendium.
 * Called from KnaveryActor._preCreate on the creating client; returns the folder's id or null.
 */
export const fileInParty = (actor, data, options) => {
  if (actor.type !== "character" || data.folder || options?.pack || actor.pack) return null;
  return partyFolder()?.id ?? null;
};

/**
 * At a GM's login, once per world each: the Party folder made (a world that has one only marks it), and the
 * characters still on the old everyone-Limited default raised to Observer. The duty GM only (duty.js).
 */
export const stampParty = async () => {
  if (!isDutyGM() || !game.user.can("SETTINGS_MODIFY")) return;
  if (!game.settings.get(SETTINGS_NS, "party-folder-made")) {
    if (!partyFolder()) await createPartyFolder();
    await game.settings.set(SETTINGS_NS, "party-folder-made", true);
  }
  if (!game.settings.get(SETTINGS_NS, "pc-observer-stamped")) {
    const { LIMITED, OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
    const old = game.actors.filter((a) => a.type === "character" && (a.ownership?.default ?? 0) === LIMITED);
    if (old.length) {
      await Actor.implementation.updateDocuments(old.map((a) => ({ _id: a.id, "ownership.default": OBSERVER })), { knNoLog: true });
    }
    await game.settings.set(SETTINGS_NS, "pc-observer-stamped", true);
  }
};
