/**
 * The thumb-tab rail: an actor sheet's pages as a column of icon buttons hung
 * off the window's edge. The mechanism is DB Mythic's (its
 * module/utils/tab-rail.js, itself after Mythic-pwd's), written anew here.
 *
 * The rail is a render PART of its own (templates/parts/tab-rail.html), so it
 * sits straight inside `.window-content`, where core's changeTab looks for the
 * tabs. That element is not positioned, so the rail is placed against the
 * window frame and hangs outside it; the stylesheet stops the frame clipping.
 *
 * Which side it hangs on is decided here: the side each user picks (setting
 * `rail-side`, per user, left by default: user, 2026-12-13), unless the rail
 * does not fit between the frame and that edge of the frame's own browser
 * window and the other side has more room. On the left the frame wears
 * `knavery-rail-left` and the stylesheet mirrors the rail. Only the frame is
 * measured, so the answer never flips because the rail changed side. A
 * popped-out sheet measures its own popup. Moving over when cramped is this
 * system's choice: a window at the screen's edge keeps its tabs in view.
 */

import { setting } from "../rules.js";

/** Each frame's rail width, measured once: _onPosition runs on every drag frame. */
const railWidths = new WeakMap();

/** Animation frames to wait for a freshly drawn rail to be laid out before giving up. */
const MEASURE_RETRIES = 4;

export const RAIL_SELECTOR = ":scope > .window-content > nav.knavery-tab-rail";

/** The rail of a sheet's frame, if it draws one. */
const railOf = (frame) => frame?.querySelector(RAIL_SELECTOR) ?? null;

/**
 * Whether the rail should hang off the left edge: on the side preferred, unless it
 * does not fit there and the other side has more room.
 * @param {{left: number, right: number}} frameBox  The frame's box in its browser window's pixels
 * @param {number} railWidth
 * @param {number} viewWidth  The width of the frame's own browser window
 * @param {"left"|"right"} [preferred]  The user's side (setting `rail-side`)
 * @returns {boolean}
 */
export const railHangsLeft = (frameBox, railWidth, viewWidth, preferred = "left") => {
  const spaceRight = viewWidth - frameBox.right;
  const spaceLeft = frameBox.left;
  if (preferred === "right") return railWidth > spaceRight && spaceLeft > spaceRight;
  return !(railWidth > spaceLeft && spaceRight > spaceLeft);
};

/** The side this user wants the rail on (setting `rail-side`): left unless they chose right. */
export const railSide = () => (setting("rail-side", "left") === "right" ? "right" : "left");

/** Place the rail of every open window that has one: after the user changes their side. */
export const placeAllRails = () => {
  for (const app of foundry.applications.instances.values()) {
    if (app.element?.classList?.contains("knavery-railed")) placeRail(app);
  }
};

/**
 * Hang the sheet's rail on the user's side, or the other when that has no room, and point its tooltips away from
 * the sheet.
 * @param {foundry.applications.api.ApplicationV2} app
 * @param {{left?: number, width?: number, scale?: number}} [position]  What _onPosition was handed: read
 *        rather than measured while the window is in the main browser window, cheap enough per drag frame
 * @param {number} [retries]
 */
export const placeRail = (app, position, retries = MEASURE_RETRIES) => {
  const frame = app?.element;
  const rail = railOf(frame);
  if (!rail || !frame.isConnected) return;
  const view = frame.ownerDocument.defaultView;
  let width = railWidths.get(frame);
  if (!width) {
    width = rail.getBoundingClientRect().width;
    if (!width) {
      if (retries > 0) view.requestAnimationFrame(() => placeRail(app, undefined, retries - 1));
      return;
    }
    railWidths.set(frame, width);
  }
  // A popped-out frame is placed inside its popup by core, so it is always measured there.
  const inMain = frame.ownerDocument === document;
  const box = inMain && Number.isFinite(position?.left) && Number.isFinite(position?.width)
    ? { left: position.left, right: position.left + (position.width * (position.scale ?? 1)) }
    : frame.getBoundingClientRect();
  const left = railHangsLeft(box, width, view.innerWidth, railSide());
  frame.classList.toggle("knavery-rail-left", left);
  for (const button of rail.querySelectorAll("button")) button.dataset.tooltipDirection = left ? "LEFT" : "RIGHT";
};

/**
 * Place the rail once the browser window the frame is in has laid it out: after
 * a render, and after a move between browser windows (Pop Out), which finishes
 * in the new window's own queue.
 * @param {foundry.applications.api.ApplicationV2} app
 */
export const placeRailSoon = (app) => {
  const view = app?.element?.ownerDocument?.defaultView;
  view?.requestAnimationFrame(() => placeRail(app));
};

/** The gap between a window and the one it opens beside. */
const BESIDE_GAP = 8;

/**
 * Where a window another opens should go: beside that window, never over it (user, 2026-12-23: the Attack and Defend
 * windows stacked "right on top of the sheet is confusing, especially in dark mode"). Right of it, top-aligned, past
 * its rail when the rail hangs right and short of the sidebar; else left of it, past a left rail; else right of it
 * over the sidebar; else core's own place (only the width). Only for a window in the main browser window.
 * @param {foundry.applications.api.ApplicationV2|null} app  The window to open beside
 * @param {number} width  The new window's width
 * @returns {{width: number, top?: number, left?: number}}
 */
export const besideWindow = (app, width) => {
  const frame = app?.rendered && !app.minimized ? app.element : null;
  if (!frame?.isConnected || frame.ownerDocument !== document) return { width };
  const box = frame.getBoundingClientRect();
  const rail = railOf(frame);
  const railWidth = rail ? (railWidths.get(frame) ?? rail.getBoundingClientRect().width) : 0;
  const railLeft = frame.classList.contains("knavery-rail-left");
  const top = Math.max(0, Math.round(box.top));
  const right = Math.round(box.right + (railLeft ? 0 : railWidth) + BESIDE_GAP);
  const left = Math.round(box.left - (railLeft ? railWidth : 0) - BESIDE_GAP - width);
  const sidebar = ui.sidebar?.element?.getBoundingClientRect?.().left;
  const edge = Number.isFinite(sidebar) && sidebar > 0 ? Math.min(window.innerWidth, sidebar) : window.innerWidth;
  if (right + width <= edge) return { width, top, left: right };
  if (left >= 0) return { width, top, left };
  if (right + width <= window.innerWidth) return { width, top, left: right };
  return { width };
};

/** Beside the actor's own sheet while it is open (the Attack, Defend, check and casting windows). */
export const besideSheet = (actor, width) => besideWindow(actor?.sheet ?? null, width);
