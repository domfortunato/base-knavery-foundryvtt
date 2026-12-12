/**
 * One tab does the jobs (2026-12-12). Foundry counts every tab a user has open as that user: each tab of
 * the active GM has `game.user.isActiveGM`, and a socket message for a user reaches all of their tabs. So a
 * job meant to run once (a player's character made by the GM, damage relayed to the GM, a round rolled,
 * an item handed over, a change-log card) ran once a tab.
 *
 * The tabs of one browser pick one of themselves for each user, the duty tab:
 * - by a Web Lock, where the page is a secure context (https, localhost): the browser hands the lock to
 *   the next tab the moment the duty tab closes or crashes;
 * - else by a lease in localStorage (plain http on a LAN), renewed by the duty tab, freed when it closes,
 *   and taken over when its holder stops answering a ping on a BroadcastChannel.
 * Two computers signed in as the same user still both act: Foundry gives no way to tell them apart.
 */

/** This tab, in the operations it starts (`change-log.js` posts only the cards of its own changes). */
export const TAB_ID = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

/** localStorage key that forces the lease where a lock would do (the probes test both ways). */
const FORCE_KEY = "base-knavery.duty-mode";
const LEASE_MS = 90_000; // a hidden tab's timers may run only once a minute (Chrome)
const BEAT_MS = 15_000;
const SETTLE_MS = 150; // for a write from another tab to land before the lease is read back
const PING_MS = 1_000;

let duty = false;
let mode = "none";
let settle;
const settled = new Promise((resolve) => { settle = resolve; });

/** Whether this tab does its user's once-only jobs. */
export const isDutyTab = () => duty;
/** Whether this tab does the GM's jobs: the duty tab of the active GM. */
export const isDutyGM = () => duty && game.user.isActiveGM;
/** As above, after the election settles (a socket message can arrive while the page loads). */
export const whenDutyTab = async () => { await settled; return duty; };
export const whenDutyGM = async () => { await settled; return isDutyGM(); };
/** Resolves once this tab knows whether it is the duty tab. */
export const dutySettled = () => settled;
/** "lock", "lease", or "none" when the browser offers neither (every tab acts, as before). */
export const dutyMode = () => mode;

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** At init: join this browser's election for this world and user. */
export const startDutyElection = () => {
  const name = `base-knavery.duty.${game.world.id}.${game.userId}`;
  let forced = null;
  try { forced = localStorage.getItem(FORCE_KEY); } catch { /* storage blocked */ }
  if (navigator.locks && forced !== "lease") byLock(name);
  else byLease(name);
};

const byLock = (name) => {
  mode = "lock";
  // Held until the tab goes: the callback's promise never settles.
  const hold = () => { duty = true; settle(); return new Promise(() => {}); };
  navigator.locks.request(name, { ifAvailable: true }, (lock) => {
    if (lock) return hold();
    duty = false;
    settle();
    // Next in line when the duty tab closes.
    navigator.locks.request(name, hold).catch((err) => console.warn("Base Knavery | waiting for the tab lock failed", err));
    return undefined;
  }).catch((err) => {
    console.warn("Base Knavery | the tab lock failed; using a lease", err);
    byLease(name);
  });
};

const byLease = (name) => {
  let channel;
  try {
    localStorage.getItem(name);
    channel = new BroadcastChannel(name);
  } catch {
    mode = "none";
    duty = true;
    settle();
    return;
  }
  mode = "lease";
  const read = () => {
    try { return JSON.parse(localStorage.getItem(name) ?? "null"); } catch { return null; }
  };
  const write = () => {
    try { localStorage.setItem(name, JSON.stringify({ tab: TAB_ID, at: Date.now() })); } catch { /* storage full */ }
  };
  const fresh = (lease) => !!lease && Date.now() - Number(lease.at) < LEASE_MS;

  let pong = null;
  channel.onmessage = ({ data }) => {
    if (data?.ping && duty) channel.postMessage({ pong: TAB_ID });
    else if (data?.pong) pong = data.pong;
  };
  const answers = async (tab) => {
    pong = null;
    channel.postMessage({ ping: tab });
    await wait(PING_MS);
    return pong === tab;
  };

  let claiming = false;
  const claim = async () => {
    if (claiming) return;
    claiming = true;
    try {
      const lease = read();
      if (lease?.tab !== TAB_ID && fresh(lease) && await answers(lease.tab)) {
        duty = false;
        return;
      }
      write();
      await wait(SETTLE_MS);
      // Two tabs claiming at once: the last write stands.
      duty = read()?.tab === TAB_ID;
    } finally {
      claiming = false;
      settle();
    }
  };
  const beat = () => {
    if (!duty) return claim();
    const lease = read();
    if (lease && lease.tab !== TAB_ID && fresh(lease)) duty = false; // another tab won a tie
    else write();
    return undefined;
  };

  setInterval(beat, BEAT_MS);
  // The duty tab closed: the first tab to see it claims at once.
  window.addEventListener("storage", (e) => { if (e.key === name && e.newValue === null && !duty) claim(); });
  window.addEventListener("pagehide", () => {
    if (duty && read()?.tab === TAB_ID) localStorage.removeItem(name);
    duty = false;
  });
  window.addEventListener("pageshow", (e) => { if (e.persisted) claim(); });
  claim();
};
