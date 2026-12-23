/**
 * The GM's own rulebook, read inside Foundry.
 *
 * Nothing of the book ships. The world stores a path to a PDF the GM put in the
 * user data folder (setting `rulebook-pdf`), and config.js RULEBOOK and the table
 * catalogue hold page numbers. The reader is one AppV2 window around an <iframe> of the
 * pdf.js viewer Foundry already serves at scripts/pdfjs (its own PDF journal
 * pages use it), so the outline, search and thumbnails come with it. The same
 * mechanism as PrinceWitherdick's mythic-bastionland-pwd.
 *
 * The GM gets the PDF there one of two ways: "Choose from this computer"
 * (pickLocalRulebook: the computer's own file dialog, then an upload into
 * RULEBOOK_DIR, as PWD does), or core's file picker in Configure Rulebook for
 * a file already on the server. It must live on the server: players are shown
 * pages from it, and a GM's other browsers read it too.
 *
 * The window never re-renders to turn a page, since that would reload the
 * frame: it drives the viewer's PDFViewerApplication (same origin) instead.
 * Page numbers are PRINTED pages; the book page adds `rulebook-page-offset`, and the PDF page is the one
 * that book page is on (two to a landscape page in DriveThruRPG's "Spreads"; rulebook-tables.js bookPages).
 */
import { RULEBOOK, SETTINGS_NS, SYS_PATH } from "./config.js";
import { emit, onSocket } from "./socket.js";
import { cataloguePage } from "./rulebook-catalogue.js";
import { bookPageOf, pdfPageOf, readLayout } from "./rulebook-tables.js";
import { F, L } from "./i18n.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const READER_ID = "knavery-rulebook";
/** Where a PDF picked from the GM's computer is uploaded, at the user data root (outside systems/). */
export const RULEBOOK_DIR = "knavery-rulebook";
const SETTINGS_MENU_ID = "knavery-settings-rulebook";

/* -------------------------------------------- */
/*  Paths and pages                              */
/* -------------------------------------------- */

export const rulebookPath = () => String(game.settings.get(SETTINGS_NS, "rulebook-pdf") ?? "").trim();
export const hasRulebook = () => /\.pdf$/i.test(rulebookPath());
export const canReadRulebook = () => game.user.isGM || game.settings.get(SETTINGS_NS, "rulebook-for-players");
const pageOffset = () => Number(game.settings.get(SETTINGS_NS, "rulebook-page-offset")) || 0;

/** The printed page a table is on, or null (config.js RULEBOOK.pages, then the table catalogue). */
export const tablePage = (name) => RULEBOOK.pages[name] ?? cataloguePage(name);

let pdfjs = null;
/** Foundry's own pdf.js build, loaded once. */
export const loadPdfjs = async () => {
  if (pdfjs) return pdfjs;
  pdfjs = await import(foundry.utils.getRoute("scripts/pdfjs/build/pdf.mjs"));
  pdfjs.GlobalWorkerOptions.workerSrc = foundry.utils.getRoute("scripts/pdfjs/build/pdf.worker.mjs");
  return pdfjs;
};

/** Each PDF's book pages by path, read once a session (a promise; null when the PDF could not be read, tried again next time). */
const layouts = new Map();
/** The same, once read, for the callers that cannot wait (opening a tab from a click). */
const knownLayouts = new Map();

/**
 * A PDF's book pages (rulebook-tables.js bookPages). Only the page sizes are read: the viewer needs
 * the right PDF page in its URL before it loads, as it turns to that page itself after its own setup.
 */
export const rulebookLayout = (path = rulebookPath()) => {
  if (!layouts.has(path)) {
    layouts.set(path, (async () => {
      const lib = await loadPdfjs();
      const task = lib.getDocument({ url: URL.parse(path) ? path : foundry.utils.getRoute(path), disableAutoFetch: true, disableStream: true });
      try {
        const layout = await readLayout(await task.promise);
        knownLayouts.set(path, layout);
        return layout;
      } finally {
        await task.destroy();
      }
    })().catch((err) => {
      console.warn("Base Knavery | reading the rulebook's page sizes failed; one book page to a PDF page", err);
      layouts.delete(path);
      return null;
    }));
  }
  return layouts.get(path);
};

/** Printed page → PDF page, never below 1. Without a layout, one book page to a PDF page. */
export const toIndex = (printed, offset = pageOffset(), layout = knownLayouts.get(rulebookPath())) => {
  const book = Math.round(Number(printed) || 1) + offset;
  return layout?.length ? pdfPageOf(layout, book) : Math.max(1, book);
};

/** PDF page → the printed page (a spread's left page), never below 1. */
export const toPrinted = (index, offset = pageOffset(), layout = knownLayouts.get(rulebookPath())) => (
  Math.max(1, (layout?.length ? bookPageOf(layout, index) : index) - offset));

/** Whether a layout holds spread sheets (two book pages to a landscape PDF page). */
export const hasSpreads = (layout) => !!layout?.length && layout.some((p) => p.half !== "full");

/**
 * The viewer's URL for a PDF under the user data folder (or an absolute URL),
 * opened at a printed page. Pure apart from getRoute, so a probe can check it.
 * `fit` adds zoom=page-fit, so a spreads PDF is sized to its landscape sheet
 * rather than a zoom pdf.js remembered from the portrait cover (user, 2026-12-22).
 */
export const viewerUrl = (path, { page = null, offset, layout = knownLayouts.get(path), fit = false } = {}) => {
  const file = URL.parse(path) ? path : foundry.utils.getRoute(path);
  const params = new URLSearchParams({ file });
  const parts = [];
  if (page) parts.push(`page=${toIndex(page, offset ?? pageOffset(), layout)}`);
  if (fit) parts.push("zoom=page-fit");
  const hash = parts.length ? `#${parts.join("&")}` : "";
  return `${foundry.utils.getRoute("scripts/pdfjs/web/viewer.html")}?${params}${hash}`;
};

/* -------------------------------------------- */
/*  The reader                                   */
/* -------------------------------------------- */

/**
 * A window still fading out after close() keeps its id in core's registry until
 * the animation ends, and its close then deletes whatever holds that id. So a
 * window is reused only while it is not closing, and a new one with the same
 * id renders only once the old has gone (B pressed twice quickly; a probe
 * reopening at once, 2026-11-13).
 */
export const isClosing = (app) => app?.state === ApplicationV2.RENDER_STATES.CLOSING;
export const renderWhenGone = (old, app) => {
  if (!isClosing(old)) return app.render({ force: true });
  return new Promise((resolve) => {
    const wait = () => (isClosing(old) ? setTimeout(wait, 50) : resolve(app.render({ force: true })));
    wait();
  });
};

/** Files already warned about for a page count other than the edition's. */
const warnedEdition = new Set();

export class RulebookReader extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: READER_ID,
    classes: ["knavery", "knavery-rulebook"],
    window: { title: "KNAVERY.Rulebook.Title", icon: "fa-solid fa-book-open", resizable: true },
    position: { width: 900, height: 820 },
    actions: {
      showPage: RulebookReader.#onShowPage,
      openTab: RulebookReader.#onOpenTab,
      choosePdf: () => pickLocalRulebook(),
    },
  };

  static PARTS = {
    reader: { template: `${SYS_PATH}/templates/apps/rulebook.html` },
  };

  /** The printed page to open at, and one asked for before the viewer was ready. */
  #page;
  #pending = null;
  /** The shown PDF's book pages, or null (one to a PDF page). */
  #layout = null;

  constructor({ page = null, ...options } = {}) {
    super(options);
    this.#page = page;
  }

  /** The GM's Show to players, in words on the title bar (user, 2026-11-14: the ⋮ menu hid it). */
  _getFrameButtons(options) {
    const buttons = super._getFrameButtons(options);
    if (!game.user.isGM) return buttons;
    return [{ action: "showPage", icon: "fa-solid fa-eye", label: "KNAVERY.Rulebook.ShowPlayers" }, ...buttons];
  }

  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    const button = frame.querySelector('.window-header button[data-action="showPage"]');
    if (button) {
      const glyph = [...button.classList].filter((c) => c === "fa-solid" || c.startsWith("fa-"));
      button.classList.remove(...glyph, "icon");
      button.classList.add("knavery-header-button");
      const icon = document.createElement("i");
      icon.className = glyph.join(" ");
      button.removeAttribute("data-tooltip");
      button.append(icon, document.createTextNode(button.getAttribute("aria-label") ?? ""));
    }
    return frame;
  }

  _getHeaderControls() {
    const controls = super._getHeaderControls();
    controls.push({ action: "openTab", icon: "fa-solid fa-up-right-from-square", label: "KNAVERY.Rulebook.OpenTab" });
    if (game.user.isGM) {
      controls.push(
        { action: "choosePdf", icon: "fa-solid fa-file-arrow-up", label: "KNAVERY.Rulebook.FromComputer" },
      );
    }
    return controls;
  }

  /** The PDF this window was drawn with, so a settings save that keeps it does not reload the book. */
  shownPath = null;

  async _prepareContext() {
    // A re-render reopens the book where the reader is, not where it was opened.
    if (this.#viewer()?.pdfDocument) this.#page = this.currentPage;
    this.shownPath = rulebookPath();
    this.#layout = await rulebookLayout(this.shownPath);
    const spreads = hasSpreads(this.#layout);
    // A spreads PDF opens on its first spread sheet, fitted: sheet 1 is the lone portrait front
    // cover, and pdf.js sizes its zoom to the page it opens on (user, 2026-12-22, "the first
    // page is the front cover only ... default to page 2").
    if (!this.#page && spreads) this.#page = toPrinted(2, pageOffset(), this.#layout);
    return { src: viewerUrl(this.shownPath, { page: this.#page, layout: this.#layout, fit: spreads }), title: L("KNAVERY.Rulebook.Title") };
  }

  _onRender(context, options) {
    super._onRender(context, options);
    const frame = this.element.querySelector("iframe.knavery-rulebook-frame");
    // Every load, not once: moving the window to a popout and back reloads the
    // frame, and the viewer's settings and the page must be applied again.
    frame?.addEventListener("load", () => this.#bindViewer(frame));
  }

  /** The frame's PDFViewerApplication, once its script has run. */
  #viewer() {
    try {
      return this.element?.querySelector("iframe.knavery-rulebook-frame")?.contentWindow?.PDFViewerApplication ?? null;
    } catch {
      return null;
    }
  }

  async #bindViewer(frame) {
    const app = frame.contentWindow?.PDFViewerApplication;
    if (!app) return;
    await app.initializedPromise;
    // Links out of the book open a new tab, never inside the frame.
    try { app.pdfLinkService.externalLinkTarget = 2; } catch { /* older viewer */ }
    // A spreads PDF (DriveThruRPG's "Spreads": two book pages to a landscape sheet) must be obviously one (user,
    // 2026-12-22, "Otherwise the GM or player scrolls and wonders why pages are missing"): a strip above the viewer
    // says so and names the book pages on the sheet shown, as the pages turn.
    const strip = this.element?.querySelector(".kn-rulebook-spreads");
    const spreads = hasSpreads(this.#layout);
    const showSpread = (pdfPage) => {
      if (!strip || !spreads) return;
      const count = this.#layout.filter((p) => p.pdf === pdfPage).length || 1;
      const left = toPrinted(pdfPage, pageOffset(), this.#layout);
      strip.textContent = F(count > 1 ? "KNAVERY.Rulebook.Spreads" : "KNAVERY.Rulebook.SpreadsOne", {
        pages: this.#layout.length, sheets: app.pagesCount, left, right: left + count - 1,
      });
      strip.hidden = false;
    };
    if (strip && !spreads) strip.hidden = true;
    // Remember the page as it turns, so a reload of the frame comes back to it.
    app.eventBus?.on("pagechanging", (e) => {
      if (!Number.isFinite(e?.pageNumber)) return;
      this.#page = toPrinted(e.pageNumber, pageOffset(), this.#layout);
      showSpread(e.pageNumber);
    });
    app.eventBus?.on("pagesinit", () => {
      const path = rulebookPath();
      // Book pages: the Spreads edition's 45 PDF pages are the same 88.
      const pages = this.#layout?.length ?? app.pagesCount;
      if (pages !== RULEBOOK.pdfPages && !warnedEdition.has(path)) {
        warnedEdition.add(path);
        ui.notifications.warn("KNAVERY.Rulebook.OtherEdition", { format: { pages, expected: RULEBOOK.pdfPages } });
      }
      const page = this.#pending ?? this.#page;
      this.#pending = null;
      if (page) app.page = toIndex(page, pageOffset(), this.#layout);
      showSpread(app.page);
    });
    // Key presses inside the PDF never reach Foundry's keyboard manager, so the
    // reader's own key (B by default) is heard here too, to close it again.
    frame.contentWindow?.addEventListener("keydown", (event) => {
      const t = event.target;
      if (event.repeat || t?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t?.tagName)) return;
      const bindings = game.keybindings.get(SETTINGS_NS, "openRulebook") ?? [];
      const mods = (b) => (b.modifiers ?? []);
      const hit = bindings.some((b) => b.key === event.code
        && mods(b).includes("Control") === event.ctrlKey && mods(b).includes("Shift") === event.shiftKey
        && mods(b).includes("Alt") === event.altKey);
      if (!hit) return;
      event.preventDefault();
      toggleRulebook();
    });
  }

  /** The printed page on screen. */
  get currentPage() {
    const app = this.#viewer();
    return app?.pdfDocument ? toPrinted(app.page, pageOffset(), this.#layout) : (this.#pending ?? this.#page ?? 1);
  }

  /** Turn to a printed page without reloading the frame. */
  goToPage(printed) {
    if (!printed) return;
    const app = this.#viewer();
    if (app?.pdfDocument) app.page = toIndex(printed, pageOffset(), this.#layout);
    else this.#pending = printed;
  }

  static #onShowPage() {
    showRulebookPage(this.currentPage);
  }

  static #onOpenTab() {
    window.open(viewerUrl(rulebookPath(), { page: this.currentPage }), "_blank", "noopener");
  }
}

/* -------------------------------------------- */
/*  Opening, toggling, showing                   */
/* -------------------------------------------- */

/**
 * GM: choose a PDF on this computer with its own file dialog, upload it into
 * RULEBOOK_DIR on the server, make it the world's rulebook and open it.
 * Must be called from a click or key press (a file dialog needs one).
 * Resolves to the stored path, or null if nothing was chosen or it failed.
 */
export const pickLocalRulebook = () => {
  if (!game.user.isGM) return Promise.resolve(null);
  if (!game.user.can("FILES_UPLOAD")) {
    ui.notifications.warn("KNAVERY.Rulebook.NoUpload", { localize: true });
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/pdf,.pdf";
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
        ui.notifications.warn("KNAVERY.Rulebook.NotPdf", { localize: true });
        return resolve(null);
      }
      resolve(await uploadRulebook(file));
    }, { once: true });
    input.click();
  });
};

/** Upload a PDF File into RULEBOOK_DIR and point the world at it. */
export const uploadRulebook = async (file) => {
  const FP = foundry.applications.apps.FilePicker.implementation;
  const note = ui.notifications.info("KNAVERY.Rulebook.Uploading", { format: { name: file.name }, permanent: true });
  try {
    const root = await FP.browse("data", "");
    if (!root.dirs.includes(RULEBOOK_DIR)) await FP.createDirectory("data", RULEBOOK_DIR, {});
    const result = await FP.upload("data", RULEBOOK_DIR, file, {}, { notify: false });
    if (!result?.path) return null;
    // A file uploaded under an old name may be another edition: read its pages again.
    layouts.delete(result.path);
    knownLayouts.delete(result.path);
    await game.settings.set(SETTINGS_NS, "rulebook-pdf", result.path);
    ui.notifications.info("KNAVERY.Rulebook.Uploaded", { format: { name: file.name } });
    openRulebook();
    // Then offer its tables: the review writes nothing until the GM presses Build.
    import("./rulebook-import.js").then((m) => m.openRulebookTablesReview());
    return result.path;
  } catch (err) {
    console.error("Base Knavery | rulebook upload failed", err);
    ui.notifications.error("KNAVERY.Rulebook.UploadFailed", { localize: true });
    return null;
  } finally {
    if (note) ui.notifications.remove(note);
  }
};

/** The Configure Rulebook settings window. */
export const openRulebookSettings = () => {
  if (!game.user.isGM) return null;
  const open = foundry.applications.instances.get(SETTINGS_MENU_ID);
  if (open) return open.render({ force: true });
  const Menu = game.settings.menus.get(`${SETTINGS_NS}.rulebook`)?.type;
  return Menu ? new Menu().render({ force: true }) : null;
};

/**
 * Open the reader, at a printed page if given. Returns the window, or null
 * (with a notice) when the world has no book or this user may not read it.
 */
export const openRulebook = ({ page = null } = {}) => {
  if (!hasRulebook()) {
    ui.notifications.warn(game.user.isGM ? "KNAVERY.Rulebook.NotSet" : "KNAVERY.Rulebook.NoCopy", { localize: true });
    return null;
  }
  if (!canReadRulebook()) {
    ui.notifications.warn("KNAVERY.Rulebook.NoCopy", { localize: true });
    return null;
  }
  const open = foundry.applications.instances.get(READER_ID);
  if (open && !isClosing(open)) {
    open.bringToFront();
    open.goToPage(page);
    return open;
  }
  const reader = new RulebookReader({ page });
  renderWhenGone(open, reader);
  return reader;
};

/** The B key: close an open reader, else open it (a GM with no book is sent to choose one). */
export const toggleRulebook = () => {
  const open = foundry.applications.instances.get(READER_ID);
  if (open && !isClosing(open)) return open.close();
  if (!hasRulebook() && game.user.isGM) return openRulebookSettings();
  return openRulebook();
};

/** GM: open the reader at a printed page on every other connected client allowed to read it. */
export const showRulebookPage = (page) => {
  if (!game.user.isGM) return;
  if (!hasRulebook()) return ui.notifications.warn("KNAVERY.Rulebook.NotSet", { localize: true });
  const others = game.users.filter((u) => u.active && !u.isSelf);
  if (!game.settings.get(SETTINGS_NS, "rulebook-for-players") || !others.length) {
    return ui.notifications.warn("KNAVERY.Rulebook.NobodyToShow", { localize: true });
  }
  const printed = Math.max(1, Math.round(Number(page) || 1));
  emit("showRulebookPage", { page: printed });
  ui.notifications.info("KNAVERY.Rulebook.ShownPlayers", { format: { page: printed } });
};

/**
 * The left-nav book button (user, 2026-12-22, "players need an easier way to open the rule book"): under the GM's
 * dashboard button, alone atop a player's toolbar. The GM always has it (with no book it opens Configure Rulebook);
 * a player's shows while a book is set and Players may read it is on. Called at renderSceneControls (knavery.js)
 * and kept in step by knaveryRulebookChanged. The Settings-sidebar button and the B key stay.
 */
export const syncRulebookHud = () => {
  const column = document.getElementById("ui-left-column-1");
  if (!column) return;
  const show = game.user.isGM || (hasRulebook() && canReadRulebook());
  const old = document.getElementById("knavery-rulebook-hud");
  if (!show) return void old?.remove();
  if (old) return;
  const b = document.createElement("button");
  b.type = "button";
  b.id = "knavery-rulebook-hud";
  b.className = "knavery-hud-button";
  b.setAttribute("aria-label", L("KNAVERY.Rulebook.Title"));
  b.dataset.tooltip = L("KNAVERY.Rulebook.Title");
  b.dataset.tooltipDirection = "RIGHT";
  b.innerHTML = '<i class="fa-solid fa-book-open" inert></i>';
  b.addEventListener("click", () => toggleRulebook());
  const dash = document.getElementById("knavery-dashboard-hud");
  if (dash) dash.after(b);
  else column.prepend(b);
};

/** Socket and settings wiring, called once from init. */
export const registerRulebook = () => {
  onSocket("showRulebookPage", (msg, senderId) => {
    if (!game.users.get(senderId)?.isGM) return;
    if (!hasRulebook() || !canReadRulebook()) return;
    openRulebook({ page: Math.max(1, Math.round(Number(msg.page) || 1)) });
  });
  // Configure Rulebook: "Choose from this computer" beside the server file picker.
  Hooks.on("renderSettingsGroupMenu", (app, html) => {
    if (app.id !== SETTINGS_MENU_ID) return;
    const picker = html.querySelector(`file-picker[name="${SETTINGS_NS}.rulebook-pdf"]`);
    if (!picker || html.querySelector(".knavery-rulebook-local")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "knavery-rulebook-local";
    button.innerHTML = `<i class="fa-solid fa-file-arrow-up" inert></i> ${L("KNAVERY.Rulebook.FromComputer")}`;
    button.addEventListener("click", async () => {
      const path = await pickLocalRulebook();
      if (path) picker.value = path;
    });
    picker.after(button);
    const build = document.createElement("button");
    build.type = "button";
    build.className = "knavery-rulebook-local";
    build.innerHTML = `<i class="fa-solid fa-table-list" inert></i> ${L("KNAVERY.RulebookTables.Open")}`;
    build.disabled = !hasRulebook();
    build.addEventListener("click", () => import("./rulebook-import.js").then((m) => m.openRulebookTablesReview()));
    button.after(build);
  });
  Hooks.on("knaveryRulebookChanged", () => {
    const open = foundry.applications.instances.get(READER_ID);
    if (open) {
      if (!hasRulebook() || !canReadRulebook()) open.close();
      // Only a different book reloads the reader; another setting saved leaves it be.
      else if (open.shownPath !== rulebookPath()) open.render();
    }
    foundry.applications.instances.get("knavery-gm-dashboard")?.render();
    foundry.applications.instances.get("knavery-welcome")?.render();
    ui.settings?.render();
    syncRulebookHud();
  });
};
