/**
 * "There is more below" (user, 2026-12-13, after Pumpkin Coach's more-below.mjs): while a Base Knavery window's text
 * runs past its bottom, a round down-arrow bounces over the foot of the box that scrolls, and a click scrolls most of
 * a page down. At the bottom it goes. Every window wearing the `knavery` class gets it (the user's answer): sheets,
 * item sheets, the system's dialogs, the dashboard, the settings windows and the welcome.
 *
 * The builder's details: the scrolling boxes are the window's content and any box inside it whose overflow-y scrolls;
 * among those shown with more below, the arrow goes to the tallest. The box's foot fades too, except a railed window's
 * content (a mask there would hide the thumb rail hanging off the window's edge, tab-rail.js). Watched on every
 * render, a scroll, a fold opened, a tab turned (its "active" class) and a resize (a page turned on the rail resizes the
 * content's children).
 */

/** How near the bottom counts as the bottom, in px. */
export const MORE_GAP = 24;

/** Whether a scrolling box has more below than the gap. Pure: any { scrollHeight, clientHeight, scrollTop }. */
export const moreBelow = (box) => Boolean(box) && box.scrollHeight - box.clientHeight - box.scrollTop > MORE_GAP;

/** Boxes shorter than this never get the arrow (a select, a one-line field). */
const MIN_BOX = 48;
const SCROLLS = /(auto|scroll)/;

/** Whether an element is drawn at all (a page the rail has not turned to is display: none). */
const shown = (el) => el.getClientRects().length > 0;

/** The window's boxes that scroll: its content, and any box inside whose overflow-y is auto or scroll. */
const scrollersOf = (content) => {
  const view = content.ownerDocument.defaultView;
  const out = [content];
  for (const el of content.querySelectorAll("*")) {
    if (el.clientHeight < MIN_BOX || el instanceof view.SVGElement) continue;
    if (SCROLLS.test(view.getComputedStyle(el).overflowY)) out.push(el);
  }
  return out;
};

const watchers = new WeakMap();

/**
 * Watch one window: `{ update, disconnect }`, or null with no content. The arrow is one button on the frame (the
 * content is not positioned, so the frame places it), kept over the bottom of the box it points into.
 */
export const watchMore = (app) => {
  const root = app?.element;
  const content = root?.querySelector(":scope > .window-content");
  if (!content) return null;
  let cue = root.querySelector(":scope > .kn-more");
  if (!cue) {
    cue = root.ownerDocument.createElement("button");
    cue.type = "button";
    cue.className = "kn-more";
    cue.hidden = true;
    const label = game.i18n.localize("KNAVERY.MoreBelow");
    cue.setAttribute("aria-label", label);
    cue.dataset.tooltipText = label;
    cue.innerHTML = '<i class="fa-solid fa-angles-down" inert></i>';
    root.append(cue);
  }
  const railed = root.classList.contains("knavery-railed");
  let boxes = [];
  let target = null;
  // A resize only measures again: scanning re-observes, and observing fires the observer, which would loop.
  const sizes = new ResizeObserver(() => update(false));
  const rescan = () => {
    boxes = scrollersOf(content);
    sizes.disconnect();
    sizes.observe(content);
    for (const child of content.children) sizes.observe(child);
    for (const box of boxes) for (const child of box.children) sizes.observe(child);
  };
  /** Point the arrow at the tallest shown box with more below; `fresh` scans the boxes again first. */
  const update = (fresh = false) => {
    if (fresh) rescan();
    target = boxes.filter((b) => b.isConnected && shown(b) && moreBelow(b))
      .reduce((best, b) => (!best || b.clientHeight > best.clientHeight ? b : best), null);
    for (const b of boxes) b.classList.toggle("kn-more-below", b === target && !(railed && b === content));
    cue.hidden = !target;
    if (!target) return;
    // Measured on screen, so undone from the window's scale.
    const frame = root.getBoundingClientRect();
    const scale = (frame.height / root.offsetHeight) || 1;
    const box = target.getBoundingClientRect();
    cue.style.bottom = `${(frame.bottom - box.bottom) / scale + 12}px`;
    cue.style.left = `${(box.left + box.width / 2 - frame.left) / scale}px`;
  };
  cue.onclick = () => target?.scrollBy({ top: Math.round(target.clientHeight * 0.8), behavior: "smooth" });
  const onScroll = () => update(false);
  const onToggle = () => update(true);
  content.addEventListener("scroll", onScroll, true);
  content.addEventListener("toggle", onToggle, true);
  // A tab turned without a render (core's changeTab moves "active"): its boxes were hidden at the last scan, so scan
  // again (review #4). Only a change of "active" counts: the arrow's own kn-more-below class must not loop.
  const isActive = (cls) => /(^|\s)active(\s|$)/.test(cls ?? "");
  const tabs = new MutationObserver((records) => {
    if (records.some((r) => isActive(r.oldValue) !== isActive(r.target.getAttribute("class")))) update(true);
  });
  tabs.observe(content, { subtree: true, attributes: true, attributeFilter: ["class"], attributeOldValue: true });
  update(true);
  return {
    update,
    disconnect: () => {
      sizes.disconnect();
      tabs.disconnect();
      content.removeEventListener("scroll", onScroll, true);
      content.removeEventListener("toggle", onToggle, true);
    },
  };
};

/** The hooks: every render of a Base Knavery window (re)starts its watch; closing ends it. */
export const registerMoreBelow = () => {
  Hooks.on("renderApplicationV2", (app, element) => {
    const root = element ?? app?.element;
    if (!root?.classList?.contains("knavery")) return;
    watchers.get(app)?.disconnect();
    const watch = watchMore(app);
    if (watch) watchers.set(app, watch);
    // Core sizes a window last in its render, after this hook: measure again once it has.
    requestAnimationFrame(() => watchers.get(app)?.update(true));
  });
  Hooks.on("closeApplicationV2", (app) => {
    watchers.get(app)?.disconnect();
    watchers.delete(app);
    app?.element?.querySelector(":scope > .kn-more")?.setAttribute("hidden", "");
  });
};
