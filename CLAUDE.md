# Base Knavery — working notes

A Foundry VTT **v14** game system (id `base-knavery`) for Knave, first and second
editions: Knave 1e plays out of the box, Knave 2e with the GM's own book (user
rulings 2026-11-14). ApplicationV2 and TypeDataModel only. Keep the code free of deprecated APIs so
it moves to v16 unchanged. Sibling of Air Bladder (the `air-bladder` repository),
whose sheet layout, CSS, item offers, art picker, change log and marketplace it ports.

**Never put private infrastructure in this repository** (user, 2026-11-18): no IP addresses,
hostnames, box or VM numbers, SSH or fleet commands, the private origin's URL, or local paths. The
repository mirrors publicly. Those details live in the maintainer's notes outside the repository.

## Content policy (non-negotiable)
- **No Knave 2e text.** Its licence allows mechanics and numbers, not
  verbatim text or art.
- **No Dungeon Crawl Classics text, ever.**
- Knave **first** edition is CC BY 4.0 (Knave 1.0, p1). Its traits, alignment,
  reaction, starting gear and 100 level-less spells ship filled in the tables
  pack (generator `KNAVE_1E_*`); a 2e table the GM builds wins by name, and
  `spell-list` can force the 1e spells (`compendium.js` `spellTableName`),
  credited in each table, LICENSE.txt, README.md and the welcome window (user
  ruling 2026-11-14). Its RULES ship too, as automation and the Knave 1e choices
  under Configure Rules as Written (0.2.0; "Configure Rules" before 2026-12-13), with the same credit and its list of changes.
  Anything else from 1e needs the same credit.
- Shipped tables are **shells**: the right name and dice, plus one placeholder
  row flagged `base-knavery.placeholder`. GMs fill them with the table importer.
  Lookups prefer a world table of the same name (`module/compendium.js`).
- The bestiary is statistics only, under generic or SRD names. "Brain flayer"
  and "eye tyrant" are left out on purpose.
- Level titles, hints and the guide are this project's own writing. Exception
  (user ruling 2026-11-13): the ability taglines (`KNAVERY.AbilityHint`) follow
  the wording of the edm00se/knave2e sheet, as lists of mechanics, not book text. A world
  playing Knave 1e shows the 1e set (`KNAVERY.AbilityHint1e`, `rules.js` `abilityHint`): CON
  poison, sickness, slots, healing; INT no spells a day; WIS spotting illusions; CHA henchmen, no
  initiative. 2e and Custom keep the 2e set (user ruling 2026-11-14).
- `questing-beast/*.pdf` is reference only and gitignored. Only the "Made for
  Knave" logos ship (in `logo/`). Never use the Knave 2e or Questing Beast
  logos.
- The disclaimer string lives in `lang/en.json` `KNAVERY.Disclaimer` and in
  LICENSE.txt and README.md. The welcome window shows it verbatim, with the
  logo credit. The sheet footer carries only `KNAVERY.DisclaimerShort` (and, on a
  character's sheet, its edition label, "1e sheet" or "2e sheet": user, 2026-12-13), in the
  user's words: "Base Knavery is an unofficial fan-made Foundry system for Knave
  (first and second editions) and is not affiliated with Questing Beast LLC."
  (rulings 2026-11-13 and 2026-11-14). The welcome window links the Knave 1e PDF
  on itch as well as the 2e book, though the 1e rules ship (user, 2026-11-14).
- The rulebook reader shows the GM's own PDF. The system stores only its path
  (setting `rulebook-pdf`) and page numbers, read from the PDF's outline and
  headings: a catalogued table's in `rulebook-catalogue.js`, the price lists' in
  `config.js` `RULEBOOK`.
- The GM may build roll tables from their own copy (user ruling 2026-11-13:
  "not a licensing issue and the system should do it"). That reading runs only
  in the GM's browser and writes only into their world. The repository,
  packs and releases still carry none of the book's text: the catalogue
  (`module/rulebook-catalogue.js`) holds table names, pages and layout only,
  and output of `tools/dev/rulebook-tables-check.mjs --show` is never committed.

## Wording: Game Master and GM (user ruling 2026-11-15)
- "Game Master" in titles and labels, and at the first mention in a standalone message (a notification,
  a chat card, a warning) or on a Guide page; "GM" after that, and in hints, tooltips and placeholders.
- Names keep their own form: the Guide's page titles end in "(GM)" (their ids are frozen), and the
  compendium is "GM Macros".

## Translations (user rulings 2026-11-15)
- The goal: the interface and the Knave 1e rules the system ships can be fully localized. Knave 2e is
  English only; if it is ever translated, we work with its translators on the 2e side (`TRANSLATING.md`).
- Interface: we ship volunteers' language files, and fans may publish translation modules.
- The i18n check accepts the two sections only a translation gives: `ItemWords.<kind>` (a kind of keys.js
  `KIND_PATTERNS`, read from its source) and `TableName.<key>` (review #5).
- Content: through Babele. `babele-template/` (`npm run build:babele`, checked by `npm run check`) holds every
  translatable entry keyed by English name; never rename a document in the generator (the ids freeze it).
  Knave 1e rows keep their English text in `flags.base-knavery.en` (the 1e gear roll reads it).
- Published translations of Knave 1e (the user's French, German and Russian PDFs) are LEFT OUT: their
  translators hold their rights. We ship volunteers' own translations of what the system ships, crediting
  Ben Milton. Until then a GM pastes translated tables with the importer's **Use as**.
- Human translations only; an AI draft needs a line in the welcome's AI disclosure.

## Layout
- `module/knavery.js`: entry point; hooks, the `game.knavery` API. The Knave sheets are registered for their own types
  only (actor: character, npc; item: the six), so a pile or a module's type never gets one (review #5). A weapon or
  spellbook dragged to the hotbar makes `game.knavery.rollItemMacro("<item uuid>")` (an unlinked token's own copy; the
  old `(actorId, itemId)` form still runs), reusing a macro only one this user wrote or whose ownership names them (or everyone) as owner, and may run
  (`canExecute`): never a player's that a GM owns only by being a GM (14.370 asks no approval, and the GM got Alice's).
- `module/config.js`: every mechanics number (levels, AC, slots…);
  `RULES_PRESETS`, each edition's value for every rule setting; the NPC lines
  (`HIRELINGS`, `NPC_PERSON`, `HENCHMEN_1E`); `SYSTEM_TABLE_NAMES`, the system's
  tables as the Tables page and the importer list them; the price lists' pages
  (`RULEBOOK`).
- `module/rules.js`: which edition the world plays (`currentRules`: 1e, 2e or
  custom, computed from the rule settings), `applyRules`, the stamp
  (`stampRules`: at the first GM login on 0.2.0+, an existing world gets the 2e
  value of every rule it never stored; a new world plays the 1e defaults), and
  `offerRulesSwitch` (asked after a table build from the 2e book).
- `module/keys.js` (0.4.0, localization Phase 0): identity by key, not English name. Every shipped
  document carries `flags.base-knavery.key` (the slug of its English name, `keyOf`); `findTable`,
  `findItemByName`, the aisles (`market`/`aisle` flags) and the Guide (page keys, heading ids
  `<page>-<heading>`) look the key up first, then the name. Callers still pass the English name.
  Items a rule reads carry `kind` (rations, torch, candle, lantern, arrows; `isKind`); `kindOfWords` (2026-12-20) is
  the kind whose word is a whole text, by key, the language file's `ItemWords` too (a career's counted item). A world
  table gets its own name's key at the GM's login (`stampTableKeys`); the importer's **Use as** sets
  another table's key. Compendium `_id`s are frozen: `npm run check:ids` (`tools/content/ids.lock.json`,
  `-- --update` to freeze new ones). Plan: `memory localization-plan-2026-11-15`.
- `module/data-models.js`: TypeDataModels. HTML fields must also be listed
  in `system.json` `htmlFields`; `npm run check:fields` enforces this.
- `module/documents/`: the Actor (slots, wound layout, damage, rest,
  change-log plumbing, `addItems` stacking) and the Item.
- `module/sheets/`: one actor sheet for character and npc, and one item sheet.
  `tab-rail.js` hangs the pages' thumb-tab rail off the window's edge (DB
  Mythic's mechanism; the rail is a render PART, `templates/parts/tab-rail.html`).
  Its side is each user's setting `rail-side` (scope "user", left by default: user, 2026-12-13), in Configure General
  (user, 2026-12-13), which players open too (the group's `players: true`, registered unrestricted), seeing and saving
  only user-scope settings (`settings.js` `mayChange`, the builder's way); near that edge of the screen it moves to the other side (`railHangsLeft`, the builder's choice).
  `besideWindow(app, width)` places a window another opens beside it, never over it (user, 2026-12-23: the Attack
  window "right on top of the sheet is confusing, especially in dark mode"): right of it past a right-hung rail and
  short of the sidebar, else left past a left rail, else right over the sidebar, else core's place. `besideSheet(actor,
  width)` is it for the actor's open sheet: `rolls.js` `promptEdge` (Attack, checks; `beside`), the cast-level
  window, `defend.js` `openDefend`; the builder's kit picker uses `besideWindow`.
  The Knave page carries the head; Inventory, Growth and Description follow.
  A character's sheet is narrow (476px since 2026-12-23, 440px before: abilities | vitals; user
  ruling 2026-11-14; at the default text size: both sheets grow with it since 2026-12-24, `textScale`); its Attack button opens one window to choose an equipped
  weapon and the edge (`rolls.js` `openAttack`); while `defend-roll` is on, Attack and Defend share its line
  (`.kn-vital-pair`, two halves, the shield steel blue; user, 2026-12-23, the pick A of three mockups). NPC sheets
  keep 640px and their attacks column.
  Every attack window lists the tokens the user can see as its Target (`visibleTargets`;
  other PCs hidden by default for a character), and the choice becomes the user's target.
  **Show to all** under every sheet's portrait (2026-12-12; `art.js` `showPortrait`): the GM on any sheet, an owner
  on theirs. It goes over the system socket, since core's `shareImage` relay drops a plain Player's, and each client
  checks the sender and shows the actor's own image. It asks first (2026-12-20, as Pumpkin Coach's `show.mjs`):
  `askShowPortrait`, a yes/no with a **Hide the name** box, ticked by default; unticked (`reveal` in the message),
  every client's picture shows the name in its title bar, ticked none does, the GM's included. A second show with the
  other choice closes the open picture and opens it again.
- Feature modules:
  - `rolls.js`: the edge prompt, checks, attacks, spells, dice; an item's chat card (`postItemCard`, 1.0.0)
    and the Inventory row's tags it shares (`itemTags`). `postRolls` sends a card answering a request (a `requestId` in
    its flags) as a private GM roll when the player's mode is Self (review #5).
  - `damage.js`: chat-card buttons and the GM relay
  - `defend.js` (2026-12-20): defend rolls behind `defend-roll` (`rules.js` `defendRolls`). The rail's Defend
    (`data-action` `defend`, under Attack, characters only) opens `openDefend` (`game.knavery.rollDefend`, a preset with
    `edge` skips the window): `templates/dialog/defend-prompt.html`, the attacker (`visibleTargets` with a filter, or
    Not on the map) and its attacks (`attacksOf`), the live "Beat" line; the card is `roll-card.html` kind `defend`
    (flag `defend`), its Roll its damage and weapon buttons bound by `bindDefendCard`. `defendBonus`, `defendOutcome`
    (beat, target = beat + 1, success, the attacker's mirrored total, maneuver). Its buttons are its own (`defendButtons`, `defendTips`:
    Attacker has Advantage | Straight Roll | Attacker has Disadvantage, actions `attackerAdvantage`, `normal`,
    `attackerDisadvantage`), keyed by the defender's own edge (`flipEdge`), the card's edge in the attacker's words
    (`attackerEdgeLabel`), its result line the total against the
    edition's number ("The attack hits: 17 falls short of 18" under 2e attacks, "…doesn't beat 11" under 1e; user,
    2026-12-22; the 2e tips say "the attacker's difficulty, 11 + the attacker's level" and "Advantage raises the
    attacker's difficulty by 5", never "the target number" — user, 2026-12-22, the Guide and the window's tips
    brought into line; p7 says both "difficulty rating" and "target number", so the cite stands), the ±5 edge inside the number (`edgeShift` in the flags); it shares `rolls.js` `bindHidePcs` (a fallback for a hidden choice) with the Attack window.
    A GM's request (2026-12-20): `gm-dashboard.js` `requestDefend(actors, spec)` (one Requests log entry, socket
    action `requestRoll` kind `defend` to each knave's active players, a public card naming the attacker by
    `requestName`); `spec` is `defendSpec(attacker, {token, weapon, mode})` (token and scene ids, attack, way, and a
    `fallback` name, attack, bonus and damage for a canvas without the token) plus the defender's edge and modifier,
    rollDamage, ideal, reason and `lock`. The player's side (`registerRequestSocket`) opens `openDefend(actor,
    {request})` (`cleanRequest`; `requestToken`: the token only on the request's scene; locked, the select, rows and way
    are disabled); the card's flag carries `requestId`, which `noteResult` reads. Sent from the Requests page (Defend
    roll, value `defend:roll`; `defendAttackers`, refilled on focus; the attacker changeable) and from an NPC's Attack
    window (`rolls.js` `promptEdge` `defendFrom`, the box `.kn-let-defend` / `letDefend`, `letThemDefend`; `attackWith`
    takes the targets left).
  - `item-offer.js`, `marketplace.js`, `character-generator.js`, `character-builder.js` (the one-window builder,
    2026-12-22: see its ruling under House rulings), `level-up.js`. `createCharacter` stamps
    `flags.base-knavery.builtFor` ("1e"/"2e", `buildEdition`: the world's edition, else in a mixed world careers →
    2e); the character sheet's footer shows "1e sheet"/"2e sheet" from it (`sheetEdition`), nothing when unflagged.
    A starting item (2026-12-20, `resolveStartingItem`): 1. the whole text (a uuid, then `findItemByName`); 2. a count
    (`countedName`: "10 candles", "Candles x10", "Candles×10", "Candles (10)", "Candles, 5"; 1 to 999), for each name
    form (as written, minus s, minus es, ies→y) the first plain gear `findFirstItem` finds (world by name, world by
    key, then every Item pack, module and world compendia included, the price list's first, by key then by name),
    then the kind's item (`keys.js` `kindOfWords`, `KIND_ITEMS`; world, then the system's two gear packs), each taken
    only when it holds more than one to a slot (`holdsSeveral`: Per slot, or the Hacks bundle for rations and
    torches), quantity the count; 3. a length (`measuredName`: ’ ′ ' ft foot feet, before or after the name) as the
    plain gear "<Name> (<n>')" or "<Name> (<n> ft)" (`findFirstItem`, both names at each step), quantity 1; 4. a
    plain one-slot item as written (`shopItemFor` does 2 and 3). `rollKnave1eGear` runs `shopItemFor` off the 1e price
    list, after its pack lookup and armor. It reads each row's English through `compendium.js` `englishRowText` (review #5):
    the `en` flag, else, for a world table standing in under another name with the same dice (Use as, TableName), the
    shipped row of the same range; a world table under the system's own name keeps its rows.
  - `initiative.js`: `KnaveryCombat`, and `KnaveryCombatant` (`CONFIG.Combatant.documentClass`, review #5): a pile never
    joins (`_preCreate` refuses, `Dropped.NoCombat`), another module's actor type rolls a plain d20 (`@CHA` unresolved
    threw Roll All); `fights` (character or NPC) also filters `pickLeaders` and the breaking-point members. The rule `initiative-rule` (0.3.0): `1e-d6` one d6 a round
    orders the sides (the GM rolls; a round a player advances is rolled by the active GM's client),
    `2e-leaders` one CHA check between the sides' leaders (`pickLeaders`, flag `leaders`) once a
    fight, `individual` core's. `setSides`, `setSurprise`, `nextSide`, acted ticks (Combatant flag
    `acted`). `combat-tracker.js`: `KnaveryCombatTracker` (`CONFIG.ui.combat`) groups the rows under
    side headers with a Next side button
  - `edit-gates.js`: who may change abilities, level, XP and the GM's notes
    (Char Gen Mode and the GM's level & XP switch), and on NPCs what only a GM
    changes: whom it belongs to (`employer`) and an animal's or vehicle's role,
    capacity, crew and speed (`mayEditTransport`), and a transport item's capacity,
    crew and speed (`stripLockedItemChanges`, `KnaveryItem._preUpdate`); the sheet disables, and
    `KnaveryActor._preUpdate` drops the rest (client-side only), warning with the
    key `stripLockedChanges` returns
  - `gm-dashboard.js` (its pages on the same thumb-tab rail, frame class `knavery-railed`;
    opened from the GM's big button atop the left toolbar, `#knavery-dashboard-hud`, on the Party page (user,
    2026-12-13; the rail keeps Requests first); pages: Requests, Damage,
    Time, Party, Dice (Random before 2026-11-15), XP, Marketplace (the aisles; `marketplace.js` `MARKET_ACTIONS`), Toggles (the players'
    switches, the portrait galleries and the random-portrait source; `art.js` `GALLERIES`; the same gallery switches
    are Configure Creation's boxes, pseudo-key `@galleries` in `settings.js`, both writing through `setGalleries`), Tables),
    `table-importer.js`, `art.js`, `change-log.js`,
    `print.js` (0.3.0: one fixed 186 × 261 mm page for both editions, built from the rules and
    the slot layout; the Printing settings in their own Configure Printing window (2026-11-15); probe `e2e-print.mjs` prints four
    knaves to PDF and asserts one page each)
  - `rulebook.js`: the GM's PDF in Foundry's bundled pdf.js viewer (an iframe
    of `scripts/pdfjs/web/viewer.html`, after Mythic-pwd), the B key, showing
    a page to players; a table's page from `rulebook-catalogue.js`, a price
    list's from `config.js` `RULEBOOK` (`tablePage`)
  - `npc-generator.js`: Create NPC (GM): a bestiary monster with HP rolled (p67), a
    person, a hireling/mercenary/expert (p59 lines and wages), a companion, or an animal or vehicle (user,
    2026-12-13: `carrierChoices`, world transport items with a Capacity then the price list's pack; `createNpc`
    takes only a uuid from that list and makes `transport.js` `transportActorData`, no coins). Two steps (user,
    2026-12-13): `pickNpcKind` (the five tiles), then `npcOptions` (name, the kind's fields, the party member,
    `assignableKnaves`: the Party folder's characters, else every character with a player; Back and Create).
    `createNpc`'s `assignedTo` (old names `employer`, `carrierOf`) sets `system.employer` on any kind and files it in
    the Party folder; the NPC sheet shows the link on every role but a transport's (`employerLabel`)
  - `hazard.js`: the dashboard's Time tab (dungeon turns, travel watches, the world
    clock, the hazard die) and the hazard cards' apply buttons: fatigue, burn,
    depletion, applied only when the GM clicks (user ruling 2026-11-14); the party
    is the Party folder (`party.js`, 2026-12-12); light items carry `system.lit`. Burn (2026-12-20) also walks every
    scene's unlinked tokens of Party members (`token.actor`, the delta's own copy), the card naming the token and scene
    (`Time.BurntOutToken`); a copy that follows the world actor already shows the world burn, so none burns twice.
    Burn puts each lit torch out through `lights.js` `putOutLight` and takes nothing more (2026-12-21)
  - `token-light.js` (user, 2026-12-20): a carried lit torch, candle or lantern lights the actor's tokens, nothing written
    to a token. `KnaveryActor.applyActiveEffects("final")` sets `carriedLight` (`burningLight`: of the actor's own items
    passing `givesLight`, the one that reaches furthest, torch > lantern > candle; null for other types or with world
    setting `token-light` off, Configure General, default on, read through `rules.js` `setting`) and pushes a marker
    (`LIGHT_MARK`, no token field) into `tokenActiveEffectChanges.final`, so core redraws its tokens on every client
    (token.mjs `_onRelatedUpdate` needs a non-empty list). A scene's darkness change refreshes its light carriers' tokens
    (`registerTokenLight`'s `updateScene` hook): core prepares no token then, and the own-light-or-torch choice reads it. `KnaveryTokenDocument` (`CONFIG.Token.documentClass`,
    `registerTokenLight`) lays the light on "final" through `ActiveEffect.applyChange` into prepared data and
    `overrides`, in the scene's units (`feetToUnits`: ft, m ×0.3, yd, mi, km; else a grid space is 5 feet), every field
    of `LIGHT_LOOK` (darkness 0 to 1: at any time of day), unless the token's own light (Token Config or an effect)
    reaches as far or is a darkness source. Reach `config.js` `LIGHT_REACH`. `givesLight` (lit, not broken, a character
    or NPC, never a transport; a lantern also needs quantity above 0, while a torch or candle shines lit at ×0, its burning
    one already off the count: `lights.js`) is also the rail flame's and the Party page's test; the row's Lit tag
    keeps the item's own state. The setting's `onChange`: `reprepareActors` then `refreshTokens` (`refreshCarriedLight`,
    core's `_onRelatedUpdate`). A scene's grid change needs no hook (its tokens are prepared again). `checkTokenClass`
    at ready warns the duty GM once (and the console) when a module replaced the token class. `isLight` lives here,
    re-exported by `hazard.js`. `KnaveryItem._preCreate` sets `system.lit` false on an item created on an actor
  - `lights.js` (user, 2026-12-21): lighting uses one up. `lightItem` (the row's flame, `game.knavery.lightItem`; owner,
    on an actor, never a transport's): a torch or candle's `system.quantity` −1 and `lit` in one update, refused at ×0
    (`KNAVERY.Lighting.NoneLeft`); a lantern's oil is its `system.uses` (`lanternOil`: 0/0 reads 1/1), −1, and an empty
    one first pours one flask (`oilFlasks`: the actor's own `inventory` of kind `oil`, keys.js, with any left; the last
    flask's row deleted) filling it to its max (`Refilled`), refused with none (`NoOil`). `putOutLight` (the flame, the
    Party page's Put out, `hazard.js` burn, `game.knavery.putOutLight`): `lit` false, nothing back; a torch or candle
    row at ×0 is deleted. Both run one at a time an item (`oneAtATime`), and the flame ignores a double click's second
    click (review #5). All `knNoLog`. A plain `update({"system.lit"})` stays a raw write (macros, probes' set-up).
    The row's tooltip `lightTip` (`LightOne`, `LightLantern`); the lantern's "Oil n/m" tag is `rolls.js` `itemTags`,
    which also shows a lit torch's or candle's ×1 (user, 2026-12-22: a lit row with no count read as the last one).
    A broken light will not light (`KNAVERY.Lighting.Broken`; the row's `canLight` hides the flame unless it is lit), and
    one that breaks while lit goes out: `goOutWhenBroken` (from `KnaveryItem._preUpdate`, every way it breaks) adds
    `lit` false to the write, and `clearEmptyBroken` (from `_onUpdate`, the writing tab: change-log.js `fromThisTab`)
    deletes a torch or candle row so left at ×0
  - `party.js` (2026-12-12): the Party folder (flag `party`, else named Party), made once at the duty GM's
    login (setting `party-folder-made`); characters and NPCs in it (subfolders too) are the Party, Time and
    XP pages' party; a new character is filed in it unless it brings a folder (`fileInParty`, the Actor's
    `_preCreate`); `stampParty` also raises Limited characters to Observer once (`pc-observer-stamped`)
  - `dropped.js` (user, 2026-12-20, after Vaults of Varn's `dropped-container.js`): Dropped Items, an Actor of the
    type `pile` ("Item pile", `PileData`, an empty schema; never `character` or `npc`, so the Party, Time and XP pages,
    the change log, token light, initiative and morale leave it out with no exception of their own). `findDroppedItems`
    by the flag `droppedItems` and the type, never the name, the lowest id of two; `stampDroppedItems` (the duty GM, at
    every login after `stampParty`) makes it when missing: the system's chest (`PILE_IMG`, `icons/chest.svg`; a pile
    still wearing core's white `icons/svg/chest.svg` gets it at that login, 2026-12-21), linked token, `{default: OWNER}` (a new object),
    in the Party folder. `dropItem` (the row's Drop, `data-action` `itemDrop`; `canDropItem`: the owner's world actor,
    gear types Give offers, never a pile) creates the copy first (unequipped, flag `dropped` = `{scene, by}`, the active
    scene or null), then deletes the original (`knNoLog`) and posts a public line (`Dropped.ChatIn` or `Chat`, flag
    `droppedLine`, `messageMode: "public"`, spoken by the knave). `dropperOf` (review #5) names the dropper as the table
    may read it, in the line, its speaker alias and the row's `by`: a character's or a player's NPC's name, else its
    token's while the nameplate shows to everyone, else "Unknown creature"; hidden when its token (an unlinked actor's
    own, else its linked tokens on the drop's scene) all are. An emptied stack (×0, `treasure.js` `isEmptied`) is never
    dropped, given (`canOfferItem`) or dragged to another sheet (`_onDropItem`), warning `Notify.EmptyStack`; Give lists
    characters and NPCs only (`canReceiveOffer`). `takeItem` (`takersFor`: a GM's Party characters, a
    player's character and NPCs owned by name, `user.character` first; several get a chooser) creates on the taker,
    then deletes from the pile. `KnaveryItem._preCreate` drops the `dropped` flag anywhere but a pile and unequips on
    one. Guards, client-side: `stripPileChanges` (the Actor's `_preUpdate`) drops a non-GM's change to Dropped Items
    itself, `_preDelete` refuses its deletion, the item sheet is read-only for a non-GM on a pile
    (`Dropped.Protected`). `game.knavery` `dropItem`, `takeItem`, `findDroppedItems`. A pile (as any actor but a
    character or NPC) is no Attack target (`rolls.js` `visibleTargets`), takes no damage (`applyDamage`), has no
    abilities (`abilityBonus` 0), does not rest, and its weapons make no hotbar macro. A drop by a hidden token tells
    only the GMs; the line and a player's pile sheet name a scene by its navigation name. A move re-reads the item
    first (another user may have taken it while a chooser was open) and warns `Dropped.TwoNow` when a delete fails
  - `sheets/pile-sheet.js` (2026-12-20): `KnaveryPileSheet`, every pile's sheet (Dropped Items and the GM's hand-made
    piles from Create Actor): rows grouped by the scene they were dropped in (the active scene first, then the others,
    a scene no longer here, No scene), each with Take, Edit and the GM's Delete; a row dragged onto a sheet moves as
    any drag does; a drop onto the pile from an actor the user owns is a Drop (`dropItem`), anything else the GM's
  - `hirelings.js`: morale prompts at breaking points in a running combat (the active
    GM; once a battle each, flagged on the Combat), the leader's CHA rally once per side
    a battle, companions exempt (p59); hirelings' wages: `system.employer` pays, due
    every 30 days of world time (`system.wageDue`), Pay on the Time tab (user rulings
    2026-11-14)
  - `welcome.js`: the welcome window, at every GM login unless setting
    `welcome-on-start` is off (user ruling 2026-11-14). It is also the README and
    the Foundry package listing (user, 2026-11-14): `npm run build:readme`
    (`tools/content/build-readme.mjs`) writes README.md's `welcome` and
    `licensing` blocks and `docs/foundry-listing.html` from `lang/en.json` and
    `welcome-data.js` (the books, links, art credits and book ends). Edit those,
    never the generated text; `npm run check` catches drift. No GitHub Pages:
    the listing's images load from the mirror's `master` (raw.githubusercontent).
  - `rulebook-import.js`: build world roll tables from the GM's PDF, with a
    review first; a rebuild replaces only tables it built that are unchanged
    (`flags.base-knavery.rulebook.hash`), never the GM's own; a renamed one is set aside, and the book's
    can be built beside it, taking its key (user, 2026-12-07). The Spells table also
    makes a spellbook and a scroll per spell in the world compendium
    `world.rulebook-spells` and links its rows to the books (`writeSpellItems`; same
    keep-what-the-GM-edited rule; still only the GM's browser and world)
  - `rulebook-tables.js` (pure: reads numbered tables from pdf.js text by
    position) and `rulebook-catalogue.js` (where each table is). Check the
    catalogue against a local PDF with
    `node tools/dev/rulebook-tables-check.mjs "<pdf>" --pdfjs <foundry>/node_modules/@foundryvtt/pdfjs/build`
  - `socket.js`: one channel, handlers by action
  - `relics.js` (1.0.0, issue #2): relic blessings. `hasBlessing` (kind "relic" with `system.blessing` written),
    `activeBlessings` (the actor's OWN items with a Blessing written and `system.blessingActive`), `blessingCap`
    (a character's `abilityBonus("CHA")`, null for an NPC), `blessingCount` (the Inventory strip's "Blessings n /
    CHA"), `setBlessing` (the row's switch; refuses past the cap with `KNAVERY.Notify.BlessingCap`, not knNoLog,
    so the change log's `bless` entry records it). `KnaveryItem._preCreate` switches an arriving item's blessing
    off; `_preUpdate` switches it off when its Blessing is cleared or it stops being a relic
  - `transport.js` (1.0.0, issue #2): animals and vehicles. `isCarrier` (a transport item with `system.capacity` > 0),
    `isTransport` (an NPC of role "transport", shown as "Animal or vehicle"; never "companion"), `ownershipFor` (a NEW
    object: Observer for all, Owner for each non-GM owner of the knave). `requestLeadOut` (the marketplace after a
    purchase lands on a character, and the row's Lead out, `itemLeadOut`): the duty GM's own tab leads out at once,
    any other sends socket action `leadOutTransport` (the row's uuid only); no GM online, the row stays and the user
    is warned. The handler (`whenDutyGM`, one lead-out a row at a time) checks the SENDER owns the row's world
    character and the row carries slots, then makes the NPC (`transportActorData`, shared with Create NPC: HP 0/0,
    capacity, crew and speed from the item, `employer` = the knave, linked Friendly token with the item's art, the
    Party folder else the knave's) and deletes
    the row (`knNoLog`), or takes one off a stack. The asking tab opens the new sheet on Inventory (operation option
    `knLeadOut`). A GM's change of a transport's `employer` makes the duty GM replace its ownership
    (`ForcedReplacement`). `edit-gates.js` drops a player's write to any NPC's `employer`, and to a transport's
    `role`, `capacity`, `crew` and `speed` or an update making an NPC one (client-side, like the other gates; no
    `gmOnlyFields`; the sheet's `transportLocked` disables those four, and a player's Role select offers no
    "transport"); `capacityVerdict` (`item-offer.js`) never refuses an overload for a transport. Gear on a
    transport is carried, never wielded or worn: it arrives unequipped (`KnaveryItem._preCreate`), its item sheet has no
    Equipped box and `KnaveryItem._preUpdate` refuses equipping it, on a pile too (review #5), its rows get no d20
    or hand, and a fist only to take off what it wore before it became one (the sheet's `canAttack`, `canCast`,
    `canEquip`, refused in the handlers too); `calcArmorPoints` is 0. Elsewhere `isTransport` spares it: the Actor's
    `applyDamage` (HP max 0: nothing, `noHp` and `KNAVERY.Damage.NoHp` on the card; then HP only, never wounds or
    tripled direct damage), the sheet's `hpPeril`, `hirelings.js` (`testsMorale`, `checkBreakingPoints`' side
    counts and its fall, `combatSide`'s rally), `rolls.js` `rollMorale`, `initiative.js` `pickLeaders`, the Fatigue
    window (unticked), Carouse and Forage (`gm-dashboard.js`), and the Give window's own group. What packed gear
    counts for (B6): `carriersOf` (the knave's transports, by `employer`), `withYou` (the character sheet's "With
    you:" line, `.kn-with-you`, entries `data-action` `openCarrier`), and each client redraws a knave's open sheet
    when its transports' loads, names, owners or Belongs to change (`followLoads`). Let it go (2026-12-13): the
    transport sheet's button (`data-action` `letGo`, `canLetGo` = `mayLetGo`: a world transport, its owners or a GM);
    `requestLetGo` refuses a player while `actor.items.size` (`KNAVERY.Transport.LetGoLoaded`), asks yes/no, then a
    GM's own deletes at once and a player's goes over socket action `letGoTransport` (the uuid only) to the duty GM,
    whose `letGo` checks the SENDER again, deletes its tokens on every scene, the actor (option `knLetGo`, so the
    asking tab says `LetGoDone`) and whispers `LetGoNote` to the GMs and its owners, spoken by its knave
  - `players.js` (2026-12-13, as Pumpkin Coach's `owned-star.mjs`): who plays an actor. `playerUsersOf`: a
    character's users assigned it (`user.character`), else its players with Owner BY NAME (never the default level);
    an NPC's owners by name, else its `knaveOf` (the `system.employer` character) players (user's answer). Shown in
    the Party page's rows (`partyRows`, an NPC's "Alice · Hireling", tooltip "Belongs to" when through the knave),
    the sheet's title bar (`actor-sheet.js` `get title`: "Alice: Mule", else a character's "PC: Aldric",
    `KNAVERY.TitlePc`, user 2026-12-20, and core's "NPC: Mule"; `_configureRenderOptions` retitles on an
    ownership or employer change; `redrawTitles` on user and character-ownership changes) and the Actors sidebar
    (`registerPlayerMarks`: `.kn-own-star` on what the viewing player owns by name; the GM sees `.kn-own-who` names;
    OWNERSHIP ONLY, no employer fallback, the builder's choice so a player's star means "yours")
  - `ammo.js` (1.0.0, issue #2): ranged weapons use up ammo, a house rule behind the world setting `ranged-ammo`
    ("Ranged attacks use up ammo", Configure Homebrew Rules since 2026-12-13, Configure Rules under Combat before, default on, OUTSIDE `RULES_PRESETS`, so
    `currentRules` never reads it). A weapon's `system.ammoType` (StringField, default "") holds an ammo kind's key
    (`config.js` `AMMO_KINDS`: arrows, sling-stones, bolts; `keys.js` kinds) or the GM's own ammo's name. `ammoOf`
    reads the field, else (blank, a pre-1.0.0 copy) the default from the weapon's key and its pack's index
    (`_stats.compendiumSource`, else both gear packs when they agree), never the name, never written. `isAmmoFor`:
    a kind by `isKind`, else the name's key (a "(10)" count allowed). `tracksAmmo`: switch on, a character, a
    ranged weapon that names ammo. `ammoCount` (the Attack window's tag, `attackRow` `ammo`), `spendAmmo` (after
    the roll in `rolls.js` `attackWith`: one from the actor's OWN first stack with any, sheet order, `knNoLog`; a
    stack left at 0 stays; with none the shot goes and the card's `.kn-ammo-note.kn-ammo-none` says so; flag
    `attack.ammo`). `rollAttack` and `openAttack` (so `game.knavery.rollAttack`) refuse a non-owner before any
    window opens. `ammoField` is the weapon sheet's and Create Item's Ammo field (ranged only, a datalist of kinds)
  - `natural.js` (user, 2026-12-20): natural attacks. `isNatural`: a weapon's `system.natural` (nullable boolean, the
    item sheet's Natural attack box, ticked as it reads); null reads the bestiary's mark by the item's id, never the name,
    from the hidden world setting `natural-attacks` (rules.js `AUTOMATIC_KEYS`), which the duty GM's
    `stampNaturalAttacks` writes at login from the monsters pack index's `items.system.natural` (the server expands an
    embedded field) whenever it differs. A setting, not the index, because players may not open the bestiary and a chat
    card renders before the ready hook (review of 3877318). `rolls.js` `attackWith` skips a natural 1's break (2e) and
    wear (1e) for one; `defend.js` gives it no Wear or Break its weapon, and `cardWeapon` refuses one. The generator's
    `NATURAL_ATTACKS` marks the bestiary's, Create NPC's `WEAPONS.punch` its own. `MONSTER_PACK` moved to `config.js`
    (`npc-generator.js` re-exports it)
  - `weapons.js` (user, 2026-12-23): a weapon's grip (the user: "long sword could be used 1 handed for d6 damage"; the
    user's answers: the Longsword ships so and any weapon's sheet has the box, it keeps 2 slots, the player picks in the
    Attack window): `system.oneHandDamage` (blank: two hands only), counted by `oneHandDamage` only on a two-handed weapon
    that strikes in melee (the item sheet's `oneHandBox`, labelled "One hand": "One-handed damage" left "damage" alone on a line); `gripOf(w, chosen, way)` ("one" only in melee), `damageFor`.
    The Attack window's `.kn-attack-grip` pair (radio `attackGrip`, "Two hands d8" / "One hand d6", `lastGrip` per weapon
    uuid, two hands first; a row's `data-grip-*`; `rollAttack`'s `gripPick`), the card's title "(one hand)", flag
    `attack.grip`, the Roll damage button's `data-grip` (damage.js); Defend lists "Longsword, one hand" as its own attack
    (row id + `GRIP_ONE`, `attackItemId` back to the item; `defendSpec`'s `grip`); tags "One hand d6" (`itemTags`), print
    "1h d6", the picker's "one hand d6". Nothing tracks hands: a grip only picks the die.
    A weapon's section, `weaponSection` (ranged when it only shoots, else two-handed by
    `hands` ≥ 2, else one-handed; a melee-or-ranged weapon by its hands), `WEAPON_SECTIONS` (one, two, ranged); the
    price list's class items "One-Handed Weapon" and "Two-Handed Weapon" carry flag `generic` (`isGenericWeapon`), kept in
    the pack and their aisle rows (frozen ids) but skipped by `choicesOfType` (the picker, Roll Everything, `validArms`)
    and the Marketplace (`aisleStock`, the GM's aisle list). `stampWorldWeapons`: the duty GM, once a world (hidden
    `weapons-folder-made`, in rules.js `AUTOMATIC_KEYS`), after `stampRules`, files a world copy (`fromCompendium`) of
    every named weapon of the world's price list in an Items folder "Weapons" (flag `weapons`) with sub-folders One-handed,
    Two-handed, Ranged (flag `weaponSection`); a name the world has is skipped; never remade.
  - `more-below.js` (2026-12-13, after Pumpkin Coach's `more-below.mjs`): the "more below" arrow, on every window wearing
    `knavery` (the user's answer: every Base Knavery window, not only what derives from a PC or NPC). `registerMoreBelow`
    (`renderApplicationV2`, `closeApplicationV2`) runs `watchMore`: the scrolling boxes are `.window-content` and any box
    inside it 48px or taller whose overflow-y is auto or scroll; the tallest shown box with more below (`moreBelow`,
    24px gap) gets the arrow (`.kn-more`, a button on the frame) and its foot fades (`.kn-more-below`), except a railed
    window's content, whose mask would hide the thumb rail. A resize only measures again (a rescan re-observes, which
    would loop). The builder's details: `.knavery > .window-content` scrolls (core's AppV2 clipped it), placed before
    the rules that keep their own.
  - `duty.js` (2026-12-12): one tab of each user does the once-only jobs. GM jobs check `isDutyGM()` (in socket
    handlers `await whenDutyGM()`), never `game.user.isActiveGM`; a user's own socket jobs (an item offer's giver
    side) `whenDutyTab()`. A Web Lock on a secure page, else a localStorage lease with a BroadcastChannel ping.
    Change-log cards come from the tab that made the change (`knaveryTab` in the operation, `change-log.js`), and
    are whispered to the actor's owners and the GMs, never its observers (user, 2026-12-13, review #4: every new
    character is Observer for everyone).
    Probe `e2e-tabs.mjs`
- `css/knavery.css`: Air Bladder's stylesheet renamed (`cairn`→`knavery`,
  `--ab-`→`--kn-`), plus a Base Knavery section at the end. Colours only
  through `--kn-*` tokens. The rules no window used (Air Bladder's leftovers and
  this system's retired windows) were deleted on 2026-12-24 after a live check
  that none of their selectors matched an open window; a rule for markup that
  is built in a template (`kn-shared-{{…}}`) or in JS counts as used.
- `src/packs/`: generated by `npm run build:content`
  (`tools/content/build-content.mjs`). **Edit the generator, not the YAML.**
  `packs/` is gitignored and built by `npm run build:packs`.

## Dev loop
- The dev server runs `dev` (world `knavery-dev`, users Gamemaster, Alice and Bob,
  no passwords); a test server runs `master`. How to reach them, pull and deploy is
  in the maintainer's private notes, not here.
- Push `dev`, then pull on the dev server for JS, template, CSS or lang changes
  (reload the browser), or redeploy the system when `system.json` or the packs change.
- Probes (`tools/dev/e2e-*.mjs`, the `dev:*` scripts) run on the **private probe
  fleet, never from the workstation** (user ruling 2026-11-13), one row per
  supported Foundry build (14.371, 14.370, 14.369, 14.368), plus a fresh-world row on the newest
  build (a world no GM has opened). Keep them all green before
  merging to master. **Day to day run only the newest build**; the older rows run
  before a release, not on every change (user ruling 2026-11-13). The report quotes
  each failing check, and a failing probe's screenshots come back with it. The
  probes read `MB_SHOTS` and `MB_TIME_SCALE` from the fleet (`tools/dev/lib.mjs`).
- A probe's page call that awaits a document write, a window's render or close, or a compendium load goes through
  `writeInPage` (`tools/dev/lib.mjs`, as in DB Mythic and Air Bladder): a plain `page.evaluate` awaiting one can lose its
  promise to a garbage collection, which Playwright reports as "Execution context was destroyed" with no navigation (the
  collected-promise flake, met in the chargen probe's parts 12 and 45; the fleet reruns such a probe once). Every such call in
  every probe uses it (2026-12-20), lib.mjs's helpers too; the plain evaluates left are reads, timers, element evaluates
  and the join flow (a navigation would leave writeInPage waiting). Its default wait is the part probes' hang guard for a
  part (240 s). A part that throws prints the probe lines it threw from.
- The part probes (2026-12-24, the user's "split the chargen probe": its 13,000 lines became five): `e2e-growth`
  (parts 1–21), `e2e-rules` (22–37), `e2e-items` (38–41m), `e2e-combat` (42–50), `e2e-builder` (51–63), sharing
  `tools/dev/parts.mjs` (the three browsers, the two probe knaves, the part runner, the cleanup). A part keeps its old
  number, so "probe part 53" here still names it; a new part goes, numbered on, in the probe that fits. Each joins as
  Alice and Bob, so the fresh-world row skips all five.
- `npm run check` (manifest, fields, i18n, readme, ids, babele) and `npm run lint` run locally.

## Git and releases
- Remotes: `origin` is a private Gitea, which push-mirrors to the public
  `github.com/domfortunato/base-knavery-foundryvtt`.
- Branches: work on `dev`; `master` is the released state.
- To release:
  1. Write a `## X.Y.Z` section in CHANGELOG.md.
  2. On `master`, run `npm run release X.Y.Z`.
  3. The tag mirrors to GitHub, and Actions attaches `system.json` and
     `system.zip`, then adds the version to the Foundry package listing
     (`tools/foundry-release.mjs`, secret `FOUNDRY_RELEASE_TOKEN`; 2026-11-27).
  4. Merge `master` back into `dev`.
  5. Retake the Foundry listing's welcome picture so its version line shows the new release (user
     ruling 2026-11-15, from 0.4.3 on): on the fleet, `--probes listing --ref <the release commit>`; show
     the user `welcome.png` before pushing; once approved, replace `docs/listing/welcome.png` under the
     SAME name (the submitted listing links that address) on `dev`, fast-forward `master` and push both.
     Only that picture; the character sheet and Attack window stay unless asked.
- **Never tag or release on GitHub directly.**

## House rulings on the rules (the user's, recorded so they are not "fixed")
- Editions (2026-11-14): a new world plays Knave 1e as written; an existing world keeps
  2e (the stamp); building tables from the 2e book asks before switching; a switch never
  changes an existing character. Rule settings: `creation-abilities`, `starting-kit`,
  `death-rule`, `healing-rule`, `spell-rule`, plus `first-level-hp`, `level-hp-rule`,
  `knave1e-xp`, `initiative-rule` (0.3.0: `1e-d6` / `2e-leaders` / `individual`; the 0.2.0 switch
  `knave1e-initiative` is gone, no migration: user ruling 2026-11-14), `advantage-mode` (0.3.0: in the presets, 1e
  2d20, 2e ±5), `show-alignment`, `show-background`, `spell-list`.
  Bundle 2 (user rulings 2026-11-14): `attack-rule` (1e quality and crits, `quality.js`;
  2e breakage, power attacks, 21+ maneuver), `price-list` (1e: pack `gear-1e`, aisles
  "Market 1e: ", henchmen paid by the day), `coins-per-slot` ("100"/"500"). A stamped
  world learns a rule added later from its other rules' edition (`rules-keys`, `topUpRules`).
- Knave 1e wear: a natural 20's armor wear is picked by the target's owner from the card's
  Wear armor button (the dialog records the card on the actor, flag `wornBy`); 0 quality
  = Broken, kept, repairable at 10% of the price a point; daily wages: Pay settles every
  day owed. Lodging & Meals and Buildings are service rows, hidden by default.
- Features C-E (user rulings 2026-11-14): the party view is the dashboard's Party tab (from 2026-12-12
  the Party folder's actors);
  an item sells for half its price, treasure (`system.treasure`) at full value (`treasure.js`), behind the player
  marketplace switch (the row's coin hidden, `sellItem` refusing a player; the GM always sells);
  rule `treasure-xp`: 2e "coin" (p12, 1 XP a coin, companions a half share p59), 1e "off",
  or 1e's designer's-note "gold" (1 XP per 100c), which still reads as Knave 1e
  (`config.js` `RULES_ALSO`; likewise a 2e world on Individual initiative reads as 2e, plan D11);
  an awarded item is `treasureCounted`. Repair under 2e attacks
  (and for gear without quality) is free (`quality.js` `repairBroken`).
- Knave 1e death: 0 HP unconscious, -1 dead (character `hp.value` min -1); no direct
  damage, so the Direct button is hidden. 1e healing: d8 + CON after a meal; a safe
  haven, all HP. 1e spells: no daily total; a card's level is the caster's level (L).
- Knave 1e creation: lowest of 3d6 per ability, swap two in the player's window
  (`validRolled` checks what the GM's client is sent), no careers, no coins, no
  spellbook, two rations, a weapon of choice, the 1e gear tables. Personality and
  Mannerism (2e tables) show under careers or once their world table exists.
- Wounds fill slots from the bottom up: empty slots first, then coin slots,
  then the lowest item. An item in a wounded slot is **Unusable**, not
  "dropped" as the book has it: the table decides later whether it was
  dropped or broken (user ruling 2026-11-14). The Inventory draws a Wound row only for a wounded slot nothing fills,
  numbered, and coin rows carry their numbers (user, 2026-12-21: each wound had also added a row at the bottom,
  so a wound on an item showed twice; `actor-sheet.js` `woundRows`). An item with Slots 0 takes no slot, so no
  wound reaches it. The Wound row is washed red as the other wounded rows are, and while the knave has a wound every
  row has a column right of its number, a broken heart on each wounded slot (user, 2026-12-21: "All wounded slots should
  also have the cracked heart ... to the right of their slot number"; the user's answer "Own column", so names stay lined
  up; `woundColumn`, `.kn-wound-mark`). The builder's detail: a row's name and tags sit in `.kn-name-line`, which wraps
  them under the name on the narrow sheet (they had dropped under the slot number, cut off).
- Shared slots (user, 2026-12-13, "more than one inventory item in a single slot", Knave 2e p6): the user's answers:
  click a row's slot number to put it in the slot of the row above, again to take it out, the rows showing the same
  number joined by a bracket; plain gear only (type `item`, one slot or less: `actor.js` `canShareSlot`); offered only
  outside Knave 1e (`rules.js` `sharesSmallItems`, 1e p4 bundles only identical items); the sheet's owner and the GM.
  Stored as `system.slotGroup` (gear only), a key the items of one slot share; `slotGroups` ignores a key on one item
  alone. `actor.inventory` pulls a slot's other items up under its first, so sheet, wounds, ammo and print read one
  order; `slotLayout` gives them one slot (`shared` first/mid/last) and `calcSlotsUsed` counts it once. `slotLayout`
  numbers the whole slots an item touches, so two Slots 0.5 items share one number and its wound (review #5); a shared
  slot starts after any part-filled one. The builder's
  details: after a switch to 1e a shared slot still counts and can be split, never joined; no cap on what shares; NPC
  and mule sheets too; an item arriving on an actor gets a slot of its own (`KnaveryItem._preCreate`); dragging a
  slot's first row moves the slot, another row dragged out leaves it (`actor-sheet.js` `_onSortItem`); the printed
  sheet writes the slot on one line.
- Rules as Written and Homebrew Rules (user, 2026-12-13): the Rules window (group `hacks`, id kept) is "Rules as
  Written". A new "Homebrew Rules" window (group `homebrew`), off by default, holds three rules written for Knave 2e
  (a fourth and a fifth since 2026-12-23, `failed-career` and `crossbow-two-slots`, below), read by `rules.js` `dexAc`, `dexRanged`, `weaponMods`,
  `rangedAbility`, and by `homebrew.js`:
  - `dex-ac`: every point of DEX adds 1 to a character's AC while no armor item is equipped, a shield or helmet
    included (user's answer), at most 7 points (AC 18, user's answer; `dexArmorPoints`, `system.dexAp`).
  - `dex-ranged`: ranged attacks roll DEX in place of WIS (`KnaveryItem.attackAbility`), every attacker's: an NPC with
    ability scores too, the Defend window's Another attack included (user, 2026-12-20, "Everyone"; a monster that rolls
    its level adds it either way). The taglines
    move "Ranged attacks" from WIS to DEX (`KNAVERY.AbilityHintHomebrew`), as do the item sheet's and Create Item's
    "Ranged (WIS)" and the Attack tooltip.
  - The two exclude each other (`settings.js` `EXCLUSIVE`): the window unticks one when the other is ticked, a forged
    save keeps the first, and if both are stored on `dexAc` wins.
  - `weapon-mods`: a weapon's `system.hitMod` and `system.damageMod`, the GM's (user: "where GM can enter";
    `edit-gates.js` drops a player's update, a create such as a move keeps them), shown on every weapon's item sheet,
    relic weapons included, while on. To hit joins the attack bonus (`rolls.js` `attackRow`, `attackWith`); Damage is
    added once after any doubled or extra dice (`withDamageMod`) in every damage roll, never below 0; tags read "d6+1"
    and "+2 to hit" (`itemTags`, print).
  - `failed-career` (user, 2026-12-23, "rename Career 2 as 'Failed Career' … items from a failed career should always
    be weightless"; "the failed career homebrew option should reference homage to Electric Bastionland"): every
    knave's Career 2 is the Failed Career (the user's answer: every knave), and what it gave weighs nothing while that
    knave carries it and the rule is on (the user's answer). Only the game's name: no Electric Bastionland text, and
    the weightless items are this system's own rule, never attributed to that book (hint, Guide, CHANGELOG say so).
    `rules.js` `failedCareer` (careers worlds only); `homebrew.js` `careersInOrder` (sort, then as made),
    `failedCareerOf` (a character's second), `isFailedCareerItem` (its `fromCareer` flag names that career, on that
    knave); `documents/actor.js` `slotsForItem` returns 0 for one, so load, wounds and print follow. `addCareer`
    sorts a new career after the others and `replaceCareer` keeps the old one's place (renumbering first when an older
    knave's careers all sort 0), so Career 2 stays Career 2. Tags: the Knave page's two lines (user, 2026-12-23:
    "Career" with the first, then "Failed Career" with the second; `actor-sheet.js` `careerLines`, `KNAVERY.CareerOne`;
    a third career the GM added joins line 1, which then reads "Careers"), the Inventory rows (`.failed-career-tag`,
    dashed muted, the career's NAME only: the user, "not that it was failed"), the builder's Career 2 label, the note
    under it (`Builder.FailedCareerNote`, "Items from a Failed Career take no slot.") and its kit rows (the career's name
    in a dashed badge, 0 slots), the creation card (`Gen.CareersFailed`); `buildCharacter` and `rollRandomArms` count
    those items as 0.
  - `crossbow-two-slots` (user, 2026-12-23, "a homebrew option for Crossbows taking two vs three slots - a game master
    can always recommend making them slow - meaning that you can't move and attack with them on the same round"; "like
    other two-handed weapons that have reach"): off by default, so a crossbow keeps Knave 1e's three slots (the crossbow
    both price lists ship). On, `homebrew.js` `crossbowSlots` gives two at most to any `isCrossbow` (a weapon that
    shoots bolts, ammo.js `ammoOf`/`kindOf`, never its name), read by `documents/actor.js` `slotsForItem` (load, wounds,
    print, the picker). The hint gives no slow advice (the user's pick of the mockups' wording: "Drop the slow
    advice"); nothing makes a crossbow slow.
  - The system's two house rules, `hard-mode-wounds` and `ranged-ammo`, moved there with their defaults (user's
    answer), so ammo stays on. All of them sit outside `RULES_PRESETS` and apply in any world (user's answer).
  - The builder's details: rule 1 is characters' only (rule 2 is everyone's, above); rule 3 is any weapon's, NPCs' too; off, the boxes hide
    and the numbers are kept.
- The Party page (user, 2026-12-13): wounds wear a broken heart (`fa-heart-crack`), on the Party page and the sheet's
  strip ("so wounds look the same everywhere"); AC right after HP, flagged while changed for now (amber, tooltip naming
  its own AC: `acOverridden`, `acDerived`); and, picked from the suggestions, rations left (a loaf of bread,
  `fa-bread-loaf`, the user's pick over the drumstick) and the abilities. The
  builder's details: the Inventory's wounded slots and the Wounded banner take the broken heart too; rations count
  the actor's own items of kind rations (`isKind`), red on a character with none, shown on an NPC only when it carries
  some; the abilities line ("STR +2 · DEX 0") on characters and NPCs but animals and vehicles (`gm-dashboard.js`
  `partyRows`).
  Put out (user, 2026-12-20, "The game master needs to be able to extinguish a player's light source from the game
  master dashboard"): a lit light's flame on a row is a link (`data-action` `putOutLight`) that sets the item's
  `system.lit` false, the GM's only; an unlit one stays a plain icon.
- Melee or ranged weapons (user, 2026-12-13, "hand axes and daggers"): a weapon's `system.attackType` may be "both",
  shown as "Melee or ranged" (the user's words, not "thrown"). The user's answers: attacking with one, the player
  chooses Melee or Ranged in the Attack window (and the weapon's own d20 asks too), starting on the way last used with
  it, Melee the first time; melee rolls STR, ranged WIS (DEX under the Homebrew rule); a ranged attack with it spends no
  ammo and its sheet has no Ammo field (the GM rules where it lands); the Knave 1e shop's Dagger and Spear ship as
  "both", a house change the Guide states (Knave 1e p3 marks no weapon as thrown). The builder's details: `KnaveryItem`
  `attackModes` and `attackAbilityFor(mode)`; `rolls.js` `attackModeOf`, the row's `both` tags (data attributes for
  the pair `.kn-attack-mode`, radio `attackMode`), `lastMode` per weapon uuid for the browser session, the card's title
  "Attack: Dagger (Ranged)" and flag `attack.mode`; a power attack only in melee; world copies of the Dagger and Spear
  keep "melee" (no migration); priced on the melee line in Create Item.
- AC for now (user, 2026-12-13, "temporarily increase or lower Armor Class", after Air Bladder and Pumpkin Coach):
  − and + under the shield on character and NPC sheets alike (the user's answer), monsters, hirelings and mules
  included. A step writes `system.acOverride` (NPCs gained it), one up or down, never below 0, and null when it lands
  on the armor's AC (`acDerived`; `actor-sheet.js` `acOverrideFor`), queued per actor so quick clicks all count. The
  builder's details: the steps sit under the shield in the HP bar's `.bar-steps` look; an NPC's box stays its own
  `armorClass`, and the AC for now shows on the line under it in amber with the arrow (`acReset`).
- Every character has an **improvised attack**: d4 with STR, no item, no
  slot, in the Attack window (`rolls.js` `IMPROVISED_ID`; user ruling
  2026-11-14).
- No failed-career hack: Knave 2e gives two careers (the third-career hack removed 2026-11-14). The Failed Career
  homebrew rule (2026-12-23, under Rules as Written and Homebrew Rules) is another thing: it renames Career 2.
- Blank Sheet is the GM's (2026-11-14; now the builder's footer button). "Players create random characters only"
  (2026-11-14) is SUPERSEDED (user, 2026-12-22): the one-window builder gives players the same pick lists the GM has.
- The one-window character builder (user, 2026-12-22, "improving the character generation process", after studying
  VoV2e's wizard; the user's answers: one window with sections stacked, players pick too): `character-builder.js`,
  `KnaveryCharacterBuilder`. Sections — name, abilities, careers, hit points, kit, traits, portrait — each with a
  reroll die and a lock (`draft.locks`; `state` is core's render state, a getter), **Roll everything unlocked** and **Create** in the footer; the live
  Slots and Armor Class in two boxes atop the Kit (`.kn-b-capacity`, user 2026-12-23: "the Slot/AC counter should
  be moved to the Kit section in a special call out", the mockups' "two boxes"; it was a footer line "HP · Slots ·
  AC", and HP shows in its own section; armor counted as worn, DEX under the Homebrew rule; the slots box red past
  them); nothing written until Create. It
  replaces the old prompt chain (the Random/Blank tiles, points, swap and weapon dialogs and
  `templates/dialog/create-character.html` are gone); `createCharacterInteractive` and `regenerateCharacter` live in
  `character-builder.js` now (Roll Character opens the builder with `applyTo`, its Create confirming then
  `applyBuilt`). The builder rolls client-side through the generator's split helpers (`drawKnave1eGearRows` +
  `gearFromRows`, `drawSpellRows`/`spellbookFromRow`, `careerChoiceList`/`resolveCareerChoice`, exported
  `STANDARD_KIT`/`KNAVE_1E_KIT`, level-up.js `applyHpStep`/`hpStepBounds`); `buildCharacter` takes `picks` pinning
  any piece, so the window's Create and a player's request make exactly what was shown. A player without
  ACTOR_CREATE sends `generatePC` with `build` (career values, spell and gear row ids, hp step rolls, raises,
  traits, portrait); the duty GM's `picksFromRequest` validates every piece against the tables and dice bounds
  (`validRaises`, `validHpSteps`, `validSpellRows`, `validGearRows`) — unlimited rerolls make forging numbers
  pointless, so bounds checks suffice. Spellbooks follow base INT even when the kit is locked (`#syncSpells`). The
  1e swap: `#applySwap` returns before work when the pair equals the current swap, since the re-render would reset
  the first select before the second is picked (the fleet caught it: no swap could ever complete).
  The chooser (user, 2026-12-22, "we need three option once 'Create Character' is click"): the sidebar's Create
  Character first asks Roll Everything | Use the Character Builder | Use blank sheet (`chooseCreation`, tiles as
  Create NPC's), plus the Take 5 HP / Roll 1d6 radio while `hp-take-5` is on, the choice riding into every path
  (`KnaveryCharacterBuilder.open({hpChoice})` seeds the HP section). The user's answers: the blank sheet stays the
  GM's (the 2026-11-14 ruling; the builder's footer Blank Sheet button is gone, the chooser's tile replaces it);
  Roll Everything makes the knave at once, no window (a player without ACTOR_CREATE sends a bare `generatePC`,
  nothing to validate); the name is First and Last name fields, type or pick (datalists from the Names and
  Surnames tables, else names.js `GIVEN`/`FAMILY`; a "-" surname half is joined once at load,
  `#loadNameLists`; `rollNameParts` splits what `rollFullName` joins); the portrait shows one sample from each
  gallery that is on (`art.js` `samplePortraitPairs`, never gameicons; the tile row's click is `pickPortrait`, the
  die re-samples). The place-points box unticks again: the uncheck handler nulls `draft.abilities` first, since
  `rollAbilities` keeps points mode by design; its checkbox also takes a firm width (core's appearance-none box
  has none, so the flex label squeezed it and the glyph painted over the words).
  The second round (user, 2026-12-22, "DUDE"): the sidebar button is **Create Knave** (`KNAVERY.CreateCharacter`,
  the key kept; the chooser window and `Builder.Title` "Character Builder" follow); the chooser's radios carry
  `Chooser.HpOffer` ("The Game Master's offer: each level gives 5 hit points, or 1d6 if you chance the roll"; the user's own one line since 2026-12-23, below) and
  the builder tile glows (`.knavery-create-chooser button[data-action="builder"]`). The name fields are labelled
  **Forename** and **Surname** (the `FirstName`/`LastName` keys' new values; inputs keep `first-name`/`last-name`),
  each with its own die (`rollNamePart`, a draw from the loaded list) and pick icon (`pickNamePart` → `#pickName`,
  a searchable DialogV2 `kn-b-name-picker`); the datalists are gone — the user: "The pick lists don't work"
  (a datalist hides every name once one is typed). **Place the {n} ability points myself** covers the starting
  level's whole allowance (`abilityBudget`: 3 + 3 a level, cap level + 2): points mode zeroes `raises`
  (`#rollRaises` returns early), `buildCharacter` skips raises when `placed`, and `validPoints(abilities, level)`
  checks the level's total and cap (the socket passes `startLevel()`). **Weapons and armor** (Knave 2e p4: "any
  armor pieces or weapons" the knave can carry, RAW — checked on the page 2026-12-22): a careers-kit builder's Kit
  gains an add select (optgroups from `weaponChoices`/`armorChoices`, the price list's pack + world items) and a ×
  per picked row (`draft.arms`, never rerolled; `#addArms` refuses past the slots, `Builder.CantCarry`); the picks
  ride as `picks.arms`/`build.arms` (names), `validArms` holds them to the choice lists (cap `ARMS_MAX` 16), and
  `buildCharacter` resolves them by name after the 1e gear (Roll Everything and the blank sheet take none — no
  window to choose in). The portrait samples are named (`.kn-b-portrait-name`), a tile's single click paints the
  draft WITHOUT a render (`#paintPortrait` — a render would replace the tile and the double-click could never
  land), a double-click opens that gallery in the sheet's own `pickArt` (`#openGallery`, `current` = the sample so
  its tab starts), and the big portrait is a button into the browser (`openPortraits`); a browser pick lands via
  `pairedTokenFor`.
  The third round (user, 2026-12-22, "still needs work"): the Attack, check and Defend windows' three edge buttons
  stand the same height (the footer `align-items: stretch`, the button a flex column), all wear `fa-dice-d20`
  (`edgeButtons`, `DEFEND_BUTTONS`), and the live roll sits in a pill at the button's foot (`edgeSubs` wraps icon
  and label in `.kn-edge-main`, `.kn-edge-sub` is the pill, `margin-top: auto` so the three pills line up); a roll
  window's hint hugs its row (`row-gap: 2px` on a `.form-group:has(> p.hint)` — the Power attack gap). Place the
  points myself is an on/off switch (the user's question, answered yes): the same checkbox wearing `.kn-switch`
  (appearance none, track and knob, box-shadow cleared). HP lines say what the rule did (the user's "makes no
  sense" card): `applyHpStep`'s own `note` carried into the builder's steps (`rollHp` stores `line`), the card
  (`Gen.LevelStep` "+1 {abilities}. {hp}", `Gen.HpLevel`, `LevelStepTook` folded in) and `rollHpForLevel`; the
  builder's HP section states the offer (`Chooser.HpOffer` as its hint) and taking the 5 shows ONE line
  (`Builder.HpTookAll`) and no die; `Gen.AbilityRoll` and `Builder.Faces` name what the three dice did
  (`facesBumps`, 1 = STR … 6 = CHA). A p4 arms pick past the slots LANDS and the footer count turns red (the
  transport-overload pattern; `CantCarry` removed — the careers kit often fills every base slot, so the refusal
  read as broken). My hand-test cleanup had turned the dev world's `hp-take-5` off, which is why the offer
  "vanished" for the user: restored true on knavery-dev.
  The fourth round (user, 2026-12-22, "the d20s are squished on top of the text. The 'meet or beat' pills are
  illegible", "text is red box is too god damn small", "WHY IS THIS TEXT SO SMALL", "it should be a toggle!!!"):
  the edge buttons' words get their own span (`edgeSubs` wraps the text in `.kn-edge-label`); the d20 sat beside
  them until the user's next screenshot (2026-12-23: "I NEVER SAID THAT THE D20 ICON MUST NOT BE ABOVE THE BUTTON
  LABEL"; beside, the narrow side buttons wrapped the words ragged and off centre), so `.kn-edge-main` is a column:
  the 18px d20 alone on top, a 5px gap, the label centred and `text-wrap: balance` (probe part 41l checks the icon
  sits above the label, centred, 3px clear); "squished" meant touching, not above. The pill is full-size over `--kn-wash`; the chooser's `.dialog-content` gap is 8px (DialogV2 nests
  two `.standard-form`s, 16px each) and the offer line 15px plain ink; the switch clears core's CHECKED glyph too
  (foundry2.css paints `\f14a` on BOTH pseudo-elements: `::after { content: none }`, the v14 gotcha below) and
  grew to 40×22; the builder's small print is 12-13px (nothing below 11); a roll window's hint hugs its label in
  a grid, the checkbox centred across both lines, and the Attack damage row wears the Defend window's callout
  (`.kn-damage-callout`, both prompts; the user's picks: "Right under the words", "Yes, match Defend"). A Spreads
  PDF opens on PDF sheet 2 fitted (`rulebook.js` `hasSpreads`, `viewerUrl`'s `fit` → `zoom=page-fit`; the user:
  "default to page 2 because the first page is the front cover only"; a calibrated page offset makes the default
  printed page 1 instead — still a spread sheet, the clamp in `toPrinted` keeps it off the cover). Roll Everything
  arms the knave (the user: "not assigning a weapon or armor???"; the pick "Armed like a player would"):
  `rollRandomArms` — a random weapon only when neither the carried items nor the careers' own hold one (a knave
  with a spear spends the slots on armor), the best body armor (most points, then fewest slots), a shield and
  helmet while they fit, careers' gear counted first. Live draws on the dev world forced three refinements, the
  builder's own: a slot is held back for the purse and for EACH ammo stack addKitAmmo will add (every first draw
  opened Overburdened; a career's sling pulls a stones stack beside the quiver); with no weapon aboard the ammo
  stacks are set aside, the quiver first (none can be shot), then the kit's rope, torches and rations in that
  order, until a weapon fits, each named on the card's Left behind line (`leftAmmo`/`leftKit`, folded into the
  returned `kitTake` so addKitAmmo skips them). Coins per level (the user's mid-plan ask): world setting `level-coins` (a
  roll formula, blank by default, the Toggles page's input validates it), rolled once a level above the first
  into the starting coins in BOTH editions (`levelCoinsFormula`, `rollLevelCoins`, `levelCoinsBounds` widening
  `validCoins`' socket bounds). The kit is p4's offer (the user: "players should be able to select any gear they
  want and not automatically be assigned gear"; the pick "Book's offer + shop with the coins"): each careers-kit
  row, the ammo and the coins carry a ticked box in the builder (`STANDARD_KIT` keys, `draft.kitTake`,
  `picks.kitTake`/`build.kitTake`, `validKitTake`; unticked rows dim `.kn-b-left` and ride as `Gen.KitLeft` on
  the card), a Marketplace hint under them (`Builder.ShopHint`); the QUIVER is offered to EVERY knave now (p4's
  own words), SUPERSEDING the only-with-a-missile-weapon reading (the 0.3.0 audit, B5) — `addKitAmmo` starts from
  arrows always, sling stones and bolts still join for weapons that shoot them, and Roll Everything takes the
  whole kit. Probe parts 53 (arms, the switch's look) and 54 (the offer, level coins, the spreads URL).
  No lone words (user, 2026-12-23, "Do not leave one or two words on a second line. It looks like crap"): the
  chooser's offer is the user's own one line, "Game Master's offer: 5 hit points or roll 1d6 per level"
  (`Chooser.HpOffer`; it replaced a break after "hit points," the same day); Create Knave's and Create NPC's tile
  titles (`.knavery-create .form-footer button > span`, DialogV2's label span) and hints (`.kn-create-sub`) take
  `text-wrap: balance` (the GM's three tiles had left "Builder" alone); and every `.knavery p` and `.hint` takes
  `text-wrap-style: pretty` (the longhand: the shorthand would also force wrapping on a line kept whole). Short
  centred lines get `balance`. Probe part 51 measures each tile line's last-line word count.
  The welcome window too (user, 2026-12-24, after the 1.1.0 listing picture; 1.1.1): its bullets and paragraphs
  balance, and the Knave 1e licence, eight lines (Chrome balances six at most), glues its last three words
  (`i18n.js` `keepTail`); the listing probe checks every line, folds open, at 16, 18 and 20px.
  The fifth round (user, 2026-12-23, "We have more work to do on the character builder"): each builder die shows
  what it rolls on, "dice icons that more closely resemble the total number of items in the table", else the
  two-dice icon (`character-builder.js` `dieIcon`: a one-die formula's faces or a list's length, shown as the
  smallest of d4/d6/d8/d10/d12/d20/d100 that holds it, a d100 as `kn-d100`; past 100, such as the
  book's d200 Names, the d100 too (user, 2026-12-23: "the dice in Name should all be percentile dice"); several
  dice at once, or no table, `fa-dice`; the formulas kept at load in `this.dice`). Font Awesome has no percentile die, so the user picked two d10s (mockups
  shown): `.kn-d100` is this project's own drawing, `icons/d100.svg` (one d10 behind, one in front with a gap, no
  numerals, face lines thick enough for a 14px button), a mask filled with the text colour like the Overdrive
  glyph. The user's pick (2026-12-23, "Use D! It looks good.") after three Font Awesome stackings (faded copy,
  outlined copy, copy behind) all read poorly at button size, and aloisdg's two-d10 picture (game-icons issue
  914, from Skoll's d10) turned to speckle there and has no stated licence. Show mockups before committing a look
  (the user, same day). The builder's paragraphs take `text-wrap: balance` (`pretty` let "greyed out." hang under
  the arms hint).
  The Kit only offers, SUPERSEDING round 4's ticked boxes and round 3's arms past the slots landing red (the user:
  "it should not allow you to fill more slots than the PC has available", "should not automatically give someone
  20 arrows", "should not automatically give everyone rope, torches and rations — it should give the OPTION … it
  can even say that GM recommends getting rations and torches"). The user's picks: Roll Everything takes the
  recommended rations and torches, the coins and the ammo its own weapons shoot, within its slots; a reroll that
  shrinks the room drops the player's NEWEST picks; the recommendation is a hint (`Builder.KitOffer`) plus a "GM
  recommends" tag on those rows (`STANDARD_KIT` `recommended`, `.kn-b-rec`). The builder's details: `draft.kitTake`
  is explicit (an offer taken only when `true`, the coins unless `false`), every key riding in `picks.kitTake` /
  `build.kitTake` (`KIT_TAKE_KEYS`; `validKitTake` keeps known booleans); `#slotState` counts the purse's slots as
  the sheet does (`kitCoinSlots`: `coins-take-slots`, `coinsPerSlot()`), the level coins always, the kit's coins
  while taken; a box or arms option that would not fit is disabled (`noRoom`, `Builder.NoRoom`; options read
  "Bow (2 slots)", `ArmsOption*`), and `#addArms` and the box handler refuse past the free slots
  (`Builder.NoRoomName`); `draft.pickOrder` records offers and arms as picked, and `#fit` (top of
  `_prepareContext`) runs the generator's pure `fitOptional` (the coins oldest, then the picks) and names what it
  set aside (`Builder.SetAside`, `.kn-b-set-aside`) until the next change; careers' items and spellbooks are never
  set aside and may overfill alone (so may the level coins: a big level-coins formula greys every box).
  `buildCharacter` holds Roll Everything and a crafted request to the same `fitOptional` (coins, offers, arms,
  ammo; `Gen.SetAside` on the card, `Gen.KitLeft` gone), its returned `kitTake` always explicit;
  `kitAmmoKind` (what a ranged weapon shoots: its Ammo's kind, arrows when it names none, null for the GM's own)
  feeds the builder's offer rows, Roll Everything's take and `rollRandomArms`' slot reserve (empty now unless a
  ranged weapon is aboard); `addKitAmmo(actor, take)` adds only kinds marked `true`. (The quiver offered to every
  knave was superseded in round 6.) The Guide's kit sentence lost a verbatim Knave 2e quote round 4 had put in it
  (the content policy).
  The sixth round (user, 2026-12-23): the Kit's drop-down and offer boxes are gone, SUPERSEDING round 5's greyed
  rows ("The recommended stuff should not be grayed out!! It should all be moved to the menu under 'Add weapons,
  armor, or other gear'"; "we might need a better menu … it should always keep the player advised as to what slots
  are being consumed"). The user's picks: a picker window; "other gear" is the kit's offers only (free, p4). The
  Kit has one button, "Add weapons, armor, or other gear" (`Builder.ArmsAdd`, `data-action` `openKitPicker`), and
  lists only what the knave starts with under a "Starting kit | Slots" head (`.kn-b-items-head`), each taken offer
  with a × (`removeTake`) and each arms pick with its ×; the coins keep their box. `KnaveryKitPicker`
  (`templates/apps/kit-picker.html`, id `knavery-kit-picker`, beside the builder) shows the two boxes (the partial
  `templates/parts/builder-capacity.html`, loaded in `knavery.js`), a search kept across renders, and the groups
  `pickerData` builds (recommended, kit, ammo, weapons, armor: `.kn-kp-group[data-group]`), each row its slots
  ("1 slot", "no slot", or "needs 2 · 1 free" with the + off; never on a taken offer), Taken or "×n", − and +; Done
  closes it, and it closes with the builder, which re-renders it on every render. The builder's public
  `addArms`, `removeArms` (the newest of that name), `setTake` (the coins' box too) and `#capacity`. Ammunition is
  offered only once a ranged weapon aboard shoots it, and a taken ammo whose weapon goes is untaken (`#fit`;
  `buildCharacter`'s `offered` likewise): the user's house rule, SUPERSEDING the quiver for every knave; p4 offers the
  quiver to every PC, and the Guide calls this the system's house rule, never the book's. Traits (the user: "the
  appropriate die icon and … a roller die next to each trait"; checked: the ten Knave 1e traits are d20 tables, Knave
  2e's Personalities p56 and Mannerisms p59 are 1–100): each row has its own die (`rollTrait`, `dieIcon` of its
  table, off while locked or with one row), drawing another row than the one shown; the section die keeps the pair
  when d20 and d100 mix. Mockups rendered with a local headless Chrome from the repo's templates were shown first
  (the extension's screenshots failed), and the user said "commit and deploy to dev". Probe parts 53, 54 (rewritten
  for the picker) and 55 (trait dice, Failed Career).
  The seventh round (user, 2026-12-23): the Kit's button reads "Click here to add weapons, armor, or other gear" and
  is solid teal ("needs a glow up or something to draw attention to it"; the user's pick of three mockups: glow, solid,
  pulse). The picker's weapons sit under Melee · one-handed, Melee · two-handed and Ranged (`pickerData`'s weapons group
  has `sections`; `kn-kp-section` h5s; the search hides empty ones), each row showing its damage (`.kn-kp-dmg`) and a
  melee-or-ranged weapon's tag (`.kn-kp-both`); every row shares one set of columns (`.kn-kp-scroll` a grid, the
  groups, sections, lists and rows `subgrid`: v14 asks for Chromium 146, Firefox 138, Safari 18.4) so the dice line up,
  and the window is 30rem wide (`kitPickerWidth`; 460px until round 8's text fix) so "melee or ranged" stays on its weapon's line. Thrown weapons stay
  as they are (the user's answer): no thrown-only weapons, the three under one-handed only. Named
  weapons (the user: "generate a list of weapons", p43's d100 table of names the source, "Messer listed under two-handed",
  the esoteric ones left out; the user's pick of the full list, less Arming Sword, Sabre and Zweihander, deleted the same
  day before any release, their frozen ids with them): the 2e gear pack's 15 one-handed and 13 two-handed at
  p38's numbers, the Dagger, Hand Axe and Spear melee or ranged, and the Knave 1e Crossbow as it is (the user's pick: d8,
  3 slots, two hands, 60c, bolts, credited CC BY in its description and LICENSE.txt) with the 2e pack's Crossbow Bolts
  (this system's addition, `KIND_ITEMS.bolts`); the names are common historical weapons this project chose, never the
  p43 table. The 2e Weapons aisle lists them, the old four rows keeping their frozen ids (`aisle`'s `legacy`, tableDoc's
  `r._id`). "The items side car" was the Items sidebar too (the user's answer): `weapons.js` `stampWorldWeapons`. Thrown
  (user, 2026-12-23): "thrown weapons are ranged weapons that do not use ammunition": `kitAmmoKind` reads a blank Ammo
  as none (it read arrows). The dev world's stray "Weapon" (an unnamed world item) deleted at the user's word. Probe part
  56.
  The eighth round (user, 2026-12-23): the ammo a weapon aboard shoots is recommended ("If the player picks a weapon that
  has ammunition then ammunition should become recommended"): `#kitAll` marks the ammo offer `recommended`, so it sits in
  the picker's Recommended group (the Ammunition group is gone), still untaken (round 5: nothing given unasked), and the
  Kit's hint becomes `KitOfferAmmo`. "GM recommends" is a solid teal badge with a thumbs-up (`.kn-b-badge.kn-b-rec`, the
  user's pick of three mockups: teal fill, teal outline, gold star), on the picker's rows too. Every Kit row's source is a
  badge (`.kn-b-badge`, `kn-b-src-*`): its career ("Alchemist, failed" under the Failed Career rule), Spellbook, Rolled
  gear, Your pick. Leaving what was given (the user: "delete the things that their careers gave them or that they got from
  other sources"; the user's answers: put back from a Left behind line, which works in Knave 1e worlds too, with no
  picker): every given row has a × (`leaveItem`, codes `career:ci:at` with `at` the career's `startingItems` place,
  `gear:i`, `kit1e:rations`, `spell:i`); `draft.left` keeps them in order and the line's names (`putBack`) return each,
  refused past the free slots or, for a spellbook, at INT; a career rerolled or picked again, or the Kit rerolled, brings
  its items back. At Create: `picks.careerLeave` / `build.careerLeave` (validated `validLeave`, mapped through
  `careersFromRequest`'s `from` so a career drawn in place of a refused one leaves nothing), `addCareer`'s `leave`,
  `buildCharacter`'s career-items loop; the rolled gear filtered by index (`build.gearLeave`, `rowsOrNull`); Knave 1e's
  rations ride `kitTake.rations = false` (`KNAVE_1E_KIT` has `key: "rations"`, and `buildCharacter` honours a `false`
  under 1e). Spellbooks (the user: "identified as spell books … delete them and pick a different spell book"; the user's
  answer, both): a "Spellbook" badge, a die per row (`rerollSpell`, never a spell held) and the picker's Spellbooks group
  (`lists.spells` from the spell list, `addSpell`/`removeSpell`, + off at INT with `SpellsFullTip`); `#syncSpells` keeps
  `spells.for`, the INT it last filled to, so a removed book is never redrawn in its place. The sheet's Inventory tags a
  career's items with its name (`homebrew.js` `careerOfItem`, `.career-tag`, tooltip `CareerItemTip`; the user's answer:
  builder and sheet), the failed one's "Alchemist, failed". Probe part 58. The builder's own detail: a defend request
  from an NPC's Attack window threw for every weapon held in two hands since the Longsword's grip (`defendSpec`'s
  `a && b ?? c` kept `false`; the fleet caught it before any release).
  Then (user, 2026-12-23, "the text for weapon dice, slots and taken seem to be very small - can the text not be larger or
  heavier"; the user's pick A of three mockups): the picker's die, slots and Taken, and the Kit list's Slots column, read
  at the names' size in Foundry's rem variables (`--font-size-14`; the tag `--font-size-13`), the slots in ink, not muted.
  The cause: the user's Font Scale sits above Foundry's default, which grows the names (rem) but not a fixed 12px. The
  picker is 30rem wide (`kitPickerWidth`, 480px at 16px) so its rows stay on one line at any Font Scale. The rest of the
  stylesheet's fixed pixel sizes (232) follow the Font Scale in a separate pass (the user's answer), mockups first.
  The ninth round (user, 2026-12-23; the user's picks of the mockups: A, A, "build as shown"):
  Abilities by the book (the user: "Subsequent levels only allow one point to be assigned per ability", after Osric
  Barrowlack, a level 2 knave with INT 4 and WIS 2; the user's answer "By the book": Knave 2e p4, the first level's 3
  points may stack; p6, each later level adds 1 to three DIFFERENT abilities, so level 2 reaches 4 only as 3 + 1).
  `level-up.js` `spreadReachable(values, level, {partial})` (total 3 + 3n, at most when partial; Σ max(0, v − n) ≤ 3;
  skipped under Knave 1e's lowest). The builder's steppers place the first level's 3 only (`Gen.PlacePoints` "Place the
  {n} first-level points myself"), SUPERSEDING round 2's "Place the {n} ability points myself covers the starting
  level's whole allowance"; every level above 1 is a row of six toggles in BOTH modes (`levelRows`, action
  `raiseToggle`, three per row, a fourth off; the user's answer "A row per level"), random at first, redrawn by the
  section's die; Create warns `Builder.PickThree`. `validPoints(abilities)` is first-level only (3, cap 3) and
  `buildCharacter` adds the raises (`p.raises` or random) to placed points too, which also fixed a dice-mode build above
  level 1 being rolled again on Create (base 3 never matched the old whole-allowance check). Char Gen Mode's
  `#holdAbilityBudget` holds back a raise `spreadReachable` refuses (`Notify.AbilityLevels`), the GM's too; existing
  characters are left alone.
  Spellbooks in their own section (the user: "a separate section of the character builder, right below the Kit
  section, and only if the character has INT points"; "pickers on their item rows"; "the spell description on hover";
  the user's answer "Only the new section"), SUPERSEDING round 8's picker group and Kit rows: `data-section="spells"`,
  lock `spells` (in SECTIONS, so Roll everything unlocked redraws it; the Kit's die no longer does), shown while
  `#spellCount()` (the starting INT since round 10, never Knave 1e) is above 0. `draft.spells.rows` holds `{id, item}` or null, an
  open row ("No spellbook yet"), so an emptied row is never redrawn; only a rise of INT draws more (`#syncSpells`, open
  rows dropped first on a fall). Each row: die (`rerollSpell`, never a spell held), pick (`pickSpell` →
  `#pickSpellDialog`, the name picker's searchable DialogV2, spells not held, each button's `data-tooltip-text` the
  row's own description, else its linked spellbook's read on first hover through `game.tooltip.activate`; `shortText`
  cuts at about 300 characters), × (`dropSpell`); `#setSpell` refuses a filled open row past the free slots. The
  Left behind line has no spellbooks now; `picks.spells`/`build.spells` carry the held books only.
  The roll windows open beside the sheet and Attack | Defend share the Knave page's line (Layout, `sheets/`).
  Probe parts 59–62.
  No repeats and a cleanup (user, 2026-12-23, "do the cleanup batch and stop the repeats", after a duplicate-code
  report): Roll Everything draws two different careers (`drawCareerExcept`, as the builder and a player's request
  already did), and no spell twice among the starting spellbooks however drawn: `drawSpellRows(count, held)`, the
  builder's die, Roll Everything and `validSpellRows` (a repeated id drawn afresh), through `compendium.js`
  `drawUntil(name, take)` (12 tries) and `drawRowExcept(name, avoid)` (then any row left at random; a list shorter than
  the count gives what it has). Merged copies: the builder's two pick lists (`#listPicker`), its arms removal
  (`#dropArmsAt`), its 3d6 (`rollDiceAbilities`), hit points (level-up.js `rollHpForLevel` returns `steps`), the first
  HP die (`firstHpDie`), the kit's ammo stack (`kitAmmoData`), the edge buttons (rolls.js `edgeButtons(read, lock,
  defs)` with defend.js `DEFEND_BUTTONS`) and their tips (`setButtonTips`), Defend's bonuses (`attackRow`'s `toHit`),
  and the builder template's section heads (inline partial `knBHead`, the same markup). Probe part 63.
  The tenth round (user, 2026-12-24; the user's answers in brackets):
  The level rows say what a click does ("Add +1" when not checked, "Clear +1" when checked, "something about all three
  being assigned"; [name the ability], [Level Up too]): `levelRows`' picks carry `tip` (`Builder.RaiseAdd`, `RaiseClear`,
  `RaiseFull` with the level, `RaiseLocked`); a full row's spare buttons are `full` with `aria-disabled`, NOT disabled (a
  disabled button shows no tooltip; the handler refuses the click), only a locked section disables them; `_onRender`
  hands a tooltip left on a replaced button to its twin (same `data-level`, `data-ability`), so it flips under the
  pointer. Level Up's `sync()` sets each label's `data-tooltip-text` the same way, plus `RaiseCapped` at 10.
  Spellbooks follow the INT the knave STARTS with, level raises included (the user's Lavinia, level 2, INT 3 + 1, had
  three; Knave 2e p4 covers only level 1, the starting level is this system's): character-generator.js
  `startingSpellCount(int)` ({n, limited}; Knave 1e's kit 0), read by `buildCharacter` after the raises, the builder's
  `#spellCount` (`finalValues`, so a row's INT toggle syncs the rows) and the request's `int` (the final INT;
  `buildCharacter` slices `p.spells` to the real count whatever a request claims). The GM's limit ("in dashboard where
  level is set"; [a list]): world setting `starting-spellbooks` (-1 one a point, the default; 0 none; 1-10 at most n;
  `spellbookLimit`), the Toggles page's select under Coins per level; its `onChange` calls every open window's
  `followSpellLimit` (the builder's: sync and render), a player's too. Cut by it, the section says so
  (`Builder.SpellsLimited`, shown even at 0 rows) and the card notes it (`Gen.SpellLimit`).
  A new sheet keeps fitting (the user's screenshot, the dropped short-sheet report back with evidence): `#fitKnavePage`
  reads layout before `fonts.ready`, fits, then checks every 150 ms for 3 s (`FIT_FOLLOW_MS`), growing while the window
  is the height it set, on the Knave page, not minimized. Probe parts 59, 61 and `fontscale` (a sheet opened afresh at
  18px does not scroll; Attack | Defend unclipped; 536px wide). The width growing with the text size is under "Text
  grows with Foundry's text size".
- Item order: a new inventory item is placed by band (weapons, armor, spellbooks, the rest)
  under the last row of its band, whatever sort it brings (`KnaveryItem._preCreateOperation`).
- Alignment and Background (Knave 1e traits) are hidden unless their switch (`show-alignment`,
  `show-background`) is on, and then show on the Knave page, never on Description; hidden ones are
  not rolled (`settings.js` `traitShown`). Backstory (`system.biography`) is guided to 35 words by a
  counter, never a limit (user, 2026-11-14).
- Item badges: `system.kind` (Ordinary, Magic, Relic, Potion; any item type) and the item type give
  each Inventory row a chit (`actor-sheet.js` `itemBadge`); magic gear keeps its type icon, glowing
  (user, 2026-11-14).
- Rations and torches per slot are the GM's settings `rations-per-slot` and `torches-per-slot` (Configure Inventory,
  Hacks; default 1 in both editions). Candles and arrows keep the shipped items' own bundles: 10 candles, 20 arrows
  a slot (user, 2026-11-14: no settings for them).
- Rest follows p12: HP back to max only after two watches of sleep and a meal; a safe haven
  also heals one wound; spellbooks reset either way (the sheet's Rest window, `KnaveryActor.rest`).
- Char Gen Mode holds every sheet's abilities, the GM's too, to the level's points: 3 + 3 per level
  above 1, no score above level + 2 (`level-up.js` `abilityBudget`, enforced in the sheet's
  `_prepareSubmitData`; user ruling 2026-11-14), and since 2026-12-23 to a spread the levels can reach: only the first
  level's 3 may share an ability, each later level adds 1 to three different ones (Knave 2e p4, p6; `spreadReachable`). With Char Gen Mode off the GM sets any score; players cannot
  (asked again 2026-12-13 after a GM-login edit looked like a player's: "Keep the GM's free edit").
- Random creation rolls 3d6 for the abilities unless the player ticks "Place the 3 ability points
  myself" (user, 2026-11-14).
- The Party and levels (user rulings 2026-12-12, after Pumpkin Coach):
  - Only the Party folder's actors appear on the Party, Time and XP pages; the GM drags NPCs and
    hirelings in. The Party page says so, and offers to move in player characters filed elsewhere.
  - A new character is Friendly and Observer for everyone (other players read its sheet; its rolls are
    the owner's only, `ROLL_ACTIONS`); a world's Limited characters were raised to Observer once.
  - Creation ends with Char Gen Mode off (Blank Sheet too; Roll Character leaves it as it is).
  - Level Up needs only the XP, not Char Gen Mode. Its Level Up with nothing ticked warns ("Choose 3 different
    abilities, or press Random"); only the Random button picks at random (user, 2026-12-13, review #4).
  - One starting level for every new character, on the dashboard's Toggles page (setting key
    `min-creation-level`, kept for old worlds; the highest-level setting is gone). Beside it since 2026-12-24 the most
    spellbooks a new knave starts with (`starting-spellbooks`, the builder ruling's tenth round).
  - A character carrying a lit light shows a flame on its thumb-tab rail, to the Inventory page.

- Combat (0.3.0, user rulings 2026-11-14): a power attack is declared in the Attack window (the tick stays;
  no card button); Knave 1e hits only above the defense; the Damage page is the Combat page; a fall marks
  the combatant defeated (and 1e 0 HP unconscious) only when crossing the line, cleared on healing, the
  GM's own skull always wins; no first-casualty morale card and no Rally under 1e attacks; the leader's fall
  is a breaking point in both editions.


- Rules found by the 0.3.0 audit (user approved 2026-11-14): a rest eats one ration; a shell Names table falls
  back to the system's own list (`names.js`, this project's writing); the 2e kit adds a quiver of 20 arrows with a
  missile weapon (this system's reading, not the book's: 2e p4 offers the quiver to every PC who can carry it, and
  never pairs arrows with slings; a sling's kit brings 20 sling stones, user ruling 2026-12-13: `addKitAmmo`); a 2e
  cast asks the level (1 to INT) and every cast card shows the save; the GM may add a third career; companions are
  an NPC role made by Create NPC (`system.employer`); Carouse (Dice) and Forage (Time) run the book's procedures
  with the numbers only.

- Issue #2 and 1.0.0 (user rulings 2026-12-12):
  - Maneuvers: the Guide explains them (a "Maneuvers and stunts" heading on Rolling and Fighting and on Combat
    (GM)), and the 2e free-maneuver line (`.card-note.maneuver`, key `KNAVERY.Roll.FreeManeuver`) gets a tooltip
    (`FreeManeuverTip`): no roll, the attacker says what they do and the GM agrees. Its trigger stays any 2e attack
    total of 21+, hit or miss (2e p20 sets no hit condition). A maneuver or stunt is an ordinary check with the
    foe's SCORE (a monster's level) typed as Difficulty, never its defense (`rollCheck` adds the 11). Nothing more
    for 1.0.0: no Maneuver choice in the Attack window, no prompt on Apply, no 1e free-stunt switch.
  - Post to chat (issue #2's "show a relic in chat", for any item): the link is in an opened Inventory row's
    description (`items-list.html`, character and NPC sheets) and the item sheet's header, `data-action`
    `itemShowChat`; only for the item's owner or a GM, hidden in the template AND refused by `rolls.js`
    `postItemCard`. The card (`roll-card.html` kind `item`, flag `itemCard`) shows the picture, type and kind, tags
    and the description enriched with secrets off, in the chat's message mode. Its label ("Post to chat") and chat
    bubble must never look like Show to all's, and it stays away from the portrait.
  - Relic blessings (ruling 5): a relic (`system.kind` "relic", any item type) gets a Blessing line on its item
    sheet (`system.blessing`, shown when Kind is Relic; no active box there). Once written, a CHARACTER's relic row
    gets a switch (`itemToggleBlessing`) and, when on, a Blessed tag; NPC sheets (so animals and vehicles) get
    neither. An NPC row's opened description still shows the Blessing text (`.knavery-item-blessing`), with no switch
    (user ruling 2026-12-13). Usable at any time; the tooltip says the book (2e p32) sets blessings each morning and
    the table keeps to that itself (no Rest picker for 1.0.0). Capped at CHA (2e p4, p32) for everyone, the GM too,
    with a warning naming CHA; switching off always works. The Inventory strip shows "Blessings n / CHA" while the
    knave carries a relic with a Blessing written, red (`.peril`) when CHA falls below the count; nothing switches
    off by itself. Only the knave's own items count. A relic that changes hands (offer, drag, market, compendium: all
    creates) arrives switched off, its Blessing kept (`KnaveryItem._preCreate`). The same in 1e and 2e worlds. Not
    for 1.0.0: the one-slot minimum (2e p32), the pilgrim's relic mark, effects that follow the blessing.
  - Animals and vehicles (rulings 1 and 2): a transport item with a Capacity (mule, horse, cart, boat) is an actor
    with its own sheet and Inventory, Air Bladder's way: an NPC of role "transport" ("Animal or vehicle", never
    "companion", 2e p53's half-share follower). Bought, it leaves the knave for its own sheet (`transport.js`); a row
    already on a character's sheet, or one bought while no GM was online, has Lead out. The buying knave's players
    own and load it, everyone else observes it; what another player drops on it becomes an offer the owner accepts
    (`offerFromDrop`). Only the GM hands it to another knave (Belongs to, `system.employer`, refused to players on
    every NPC), and its owners follow. Only the GM sets its Slots, Crew, Speed and Role too (user ruling 2026-12-13):
    its owners' writes to them are dropped and its sheet shows them disabled; its owners keep its name, HP, AC,
    Inventory and description. This project's consequence, not the ruling: a player's change of any NPC's role to
    "transport" is dropped, with capacity, crew and speed in that update, and a player's Role select on another NPC
    has no "Animal or vehicle". The builder's own extra: a player whose NPC write is trimmed (these four, or any
    NPC's employer) is warned with `KNAVERY.Notify.GmOnlyField`, not the Char Gen Mode warning (`FieldLocked`) an
    employer write showed before. A row waiting with Lead out keeps what it was bought with: a transport ITEM's
    Capacity, Crew and Speed are the GM's as well (user ruling 2026-12-13, "close the mule gap"; `edit-gates.js`
    `stripLockedItemChanges` from `KnaveryItem._preUpdate`, the item sheet's `transportLocked`). Known limits, left as
    they are: the lock is client-side, as the other gates are; an Active Effect on an item packed onto it (any owner
    may add one on the item sheet) still changes its prepared capacity; its Max HP and AC stay its owners' (the user
    locked only the four fields).
    Let it go (user, 2026-12-13): an animal or vehicle that was sold, died or was left behind leaves the world from its
    sheet, its owners only once it carries nothing ("as long as it can't be let go by a player if it still has
    inventory"); the GM at any time. The builder's details: a yes/no first; its tokens leave every scene; the GMs and its
    owners are whispered who let what go, so the GM can settle coins; a GM must be online for a player's.
    Loading past its slots is allowed and the count turns red (`actor.overloaded`,
    the strip's `.peril`). Its sheet hides morale, attacks, wage and checks and shows HP, AC, Slots, Crew, Speed and
    Belongs to. Animals with no capacity (dog, goat) stay rows. Knave 1e's prices give no capacities (1e p3), so its
    beasts, carts and boats keep the 2e capacities they ship with (2e p38), a house mapping the Guide states.
  - Create NPC's Animal or vehicle (user, 2026-12-13): the GM makes a transport without a purchase, picking a
    transport item with a Capacity (world items first, then the price list's pack) and the knave it belongs to, or
    no one yet (then Observer for all, no employer). The same NPC as a lead-out, no coins, no row deleted. The
    builder's details: only the GM's own window offers it (Create NPC is GM-only), and the uuid must be one the list
    offers.
  - Create NPC in two steps (user, 2026-12-13): the five kinds first, then a window tailored to the kind, including
    the party member it is assigned to, for every kind, Monster and Person too (user's answer); one assigned to a
    party member is filed in the Party folder (user's answer), one assigned to no one is not. The builder's details:
    the list is the Party folder's characters (all characters with a player when it has none); the link's label
    follows the role (Employer, Companion of, Belongs to, Assigned to), and only the GM changes it, as before.
  - "1e sheet" / "2e sheet" (user, 2026-12-13): a character sheet says which edition built it, in the footer;
    characters made before it are left unmarked (user's answer). Not on NPCs, not on the printed sheet.
  - The portrait picker (user, 2026-12-13): the shipped gallery's tab names its artist, "Jon Aspeheim" (the user typed
    "Aspenheim"; the project's spelling, his itch page's, stands), and a tab name may take two lines in smaller type
    when it does not fit: only that tab shrinks (`art.js` marks it `kn-tab-wrapped`).
  - Hiding a shipped gallery (user, 2026-12-13): a setting, all on by default, untick to hide. It already existed
    on the dashboard's Toggles page; Configure Creation gained the same switches over the same stored value
    (`portrait-galleries`), no second copy.
  - The shop window's purse and slot count follow its actor and payer while open (hooks, off on close; review #5).
  - The Marketplace on NPC sheets (user, 2026-12-13): the Inventory's Marketplace control shows on any sheet the user
    may edit (`showShop`), NPCs included, under the same player switch. Buy on an NPC's shop: the item lands on the
    NPC and the knave it belongs to pays (user's choice: `marketplace.js` `payerFor`, the NPC's `system.employer`,
    a character only, and only one the user owns; none, and Buy is off, `KNAVERY.Market.NoPayer`). The builder's
    details: the purse shows the payer's coins with "(name pays)"; the chat line names the NPC
    (`Market.BoughtFor`), spoken by the knave, whispered to the GMs and both actors' owners; Take stays the GM's
    (Char Gen Mode's only on a character, `mayTakeFree`); `acquire` refuses an actor the user does not own; a
    transport bought onto an NPC stays a row (only a character leads out). Selling stays on characters' rows.
  - The NPC sheet's role line (user, 2026-12-13): each label wraps with its control (`.kn-field-pair`), and an empty
    Belongs to or Employer reads "No one yet" (`KNAVERY.Npc.NoOne`), not a dash; those two take the rest of their
    row so a long knave's name shows whole (`.kn-field-wide`; "names are cut off").
  - Who plays it (user, 2026-12-13): "do as Pumpkin Coach does" in the Actors sidebar and the Party page, and (user's
    answer) the players' names in the sheet's title bar; an NPC no player owns names the players of the knave it
    belongs to or works for (user's answer). `players.js`.
  - A hurt mule (ruling 3): an animal or vehicle starts with blank HP (0/0), and damage or fatigue does nothing
    until the GM sets its HP (blank means Max HP 0); its damage card says so, and it shows no peril, is not dead and
    is not defeated. After that it takes HP only and dies at 0 (dead and defeated, as other NPCs). It never takes
    wounds or tripled direct damage, never rolls morale and never counts toward a side's breaking points, nor is its
    fall one. Its load stays on its sheet. Carouse and Forage leave it out; Fatigue lists it unticked. Any other NPC
    at 0/0 keeps the old behaviour. This project's consequence, not the ruling: the automatic leader pick
    (`initiative.js` `pickLeaders`, which also picks the 2e initiative leader) and the rally's list of leaders
    (`hirelings.js` `combatSide`) leave it out, though the GM may still choose it as a side's leader by hand.
  - What packed gear counts for (ruling 4): food and loot packed on a mule count. A rest eats from the knave's own
    mule when their pack has no ration: `KnaveryActor.rest` takes it from an animal or vehicle that belongs to the
    knave AND that the resting user owns (one they only observe is left alone), by the pack's own rule (the stack
    with the fewest left, `knNoLog`), and the rest card names it (`KNAVERY.RestCard.AteFrom`) and stays the last
    message. Treasure on ANY NPC in the Party folder (a mule, a porter) counts when the party brings loot back, once
    any knave who helped is ticked, never only under its own knave's tick (the XP page's Treasure brought back,
    `gm-dashboard.js` `treasureRowCounts`, rows marked `data-party-npc`), split as the knaves' own (companions' half
    share, `treasureCounted`, the `treasure-xp` rule unchanged). Arrows must be on the knave to be shot (`ammo.js`)
    and a relic loaded onto a mule is switched off (`KnaveryItem._preCreate`): no code of their own. From the
    approved B6 plan: the knave's Inventory page gets a "With you: Mule 12/50" line on its own row below the strip,
    each entry opening that sheet; no line when nothing belongs to the knave. The Guide's Animals and vehicles parts
    (players, Items (GM)) call these house rulings.
  - The B6 brief's and builder's details, not the user's rulings: the line sits on its own row because two items on
    the strip's line wrap at 440px; an entry is red (`.peril`) when its animal is loaded past what it carries; the
    line lists only what the user can see, and gives a Limited viewer the name alone; the rest's ration may come
    from any of the knave's animals the user owns, in the Party folder or not; the Guide's Rest and Treasure and
    selling paragraphs say so too.
  - Ammo (ruling 6): ammo is a stack with a quantity. A ranged shot takes one from the knave's own pack, and the
    card says how many are left. With none, the shot still goes, the card says so, and the GM rules. The switch is on
    in every world and can be turned off in Configure Rules (Configure Homebrew Rules since 2026-12-13). NPCs shoot freely. With ruling 4: arrows must be on the
    knave to be shot (a mule's never count).
  - Knave 1e ammo (ruling 7): the 1e shop adds Sling Stones (20) and Crossbow Bolts (20) beside Arrows (20), priced
    like Arrows (20) at 5 copper (a house price: Knave 1e prices neither); each one's description is a bare notice,
    a credit line and nothing more: "Not in Knave 1e: this system's addition, priced like the arrows." (user,
    2026-12-13, review #4, "Bare notice only"; the AI disclosure stays as it is). LICENSE.txt and the Market 1e
    Weapons aisle's description list them, with the Dagger and Spear, among the changes (CC BY).
  - From the approved B5 plan (2026-12-12), around rulings 6 and 7: a weapon's Ammo field (`system.ammoType`) names
    what it shoots; shipped, both Bows arrows, both Slings sling stones, the 1e Crossbow bolts, and shipped Arrows,
    Sling Stones and bolts carry a kind (so the 2e Sling Stones gained one). A stack matches by its kind, else by its
    name's key for homebrew (Darts). A world copy with the field blank reads its pack's when read, never written,
    and the pack decides, never the name (the two Slings share one). The two 1e additions hold 20 a slot, like Arrows
    (20). The shot spends after the roll, from the knave's own top stack, `knNoLog`; a stack stays at 0 so + recovers
    it. Melee, the improvised attack, a weapon naming no ammo and NPCs spend nothing. `rollAttack` and
    `game.knavery.rollAttack` refuse anyone who is not the owner. The switch ("Ranged attacks use up ammo",
    `ranged-ammo`) sits under Combat, outside the edition presets, so a world still reads as 1e or 2e. The item sheet
    and Create Item show the Ammo field. The Guide (Rolling and Fighting, Combat (GM), Items) says how to make custom
    ammo and calls ammo this system's house rule: neither book counts shots. Left out: a once-only fill, a refusal at
    0. (B5 also left the kit alone, so a 2e slinger got arrows; since 2026-12-13 the kit brings sling stones, below.)
  - The B5 builder's own extras, not the user's or the plan's: an emptied stack shows ×0, keeps its + (`KnaveryItem`
    `hasPlusMinus`) and cannot be sold (`treasure.js` `canSell`); the Attack window's count and the card's no-ammo
    line are red at 0; a kind's name typed in the user's language maps to the kind; an empty top stack is skipped for
    the next that has any; the card names the ammo and counts what is left across the knave's stacks; the two 1e
    additions sit last in their aisle so its other rows keep their ids; `openAttack` refuses a non-owner as well, and
    `rollAttack` a weapon carried by another actor.
  - A slinger's kit (user ruling 2026-12-13, a house change): a Knave 2e starting kit whose missile weapon is a sling
    brings 20 sling stones (the 2e pack's Sling Stones), not the quiver of 20 arrows this system had given with any
    missile weapon; a bow still brings the arrows, and Knave 1e's kit still has no ammo. The book never gave a sling
    arrows (user, 2026-12-13): 2e p4 offers every PC the quiver if they can carry it, whatever their weapons. The
    Guide's Rules: Knave, Knave 2e or a Mix (GM) page (Creation, Starting kit) calls it this system's house change.
  - The slinger brief's and builder's details, not the user's ruling: `character-generator.js` `addKitAmmo`
    (applyBuilt calls it; nothing unless `usesCareers()`) gives 20 of each ammo kind the knave's ranged weapons shoot
    (`ammo.js` `ammoOf`, `kindOf`), each kind once (a ranged weapon naming no ammo is thrown since 2026-12-23 and
    brings none, superseding "arrows also"); a crossbow (a
    career's, or the 1e gear's) 20 Crossbow Bolts (20); the GM's own ammo (Darts) nothing. A kind the knave already
    carries a stack of (`isAmmoFor`) is skipped. Each is found by `findItemByName` (a world item of that name first),
    of type item. The `ranged-ammo` switch does not matter: the kit is the kit. The book (2e p4) offers the quiver to
    every PC who can carry it; giving ammo only with a missile weapon is this system's reading (the 0.3.0 audit), and
    the comments and the Guide say so. A plain 2e world reaches the bolts too: a career's crossbow (the GM's table
    built from the book) resolves to the 1e gear's Crossbow, so it now brings bolts, not arrows.

- Career items become the shop's items (user, 2026-12-20): a career's "10 candles" is a full stack of the shop's
  Candles, ten to a slot (its ten uses are the stack's quantity, with − and +), not an item named "10 candles"; and
  (user's answer, "same batch") a career's length is the shop's item: 50’ rope, 10’ pole, 10’ chain and 300’ twine are
  Rope (50'), Pole (10'), Chain (10 ft) and Twine (300 ft), Rope (50 ft) and Pole (10 ft) on Knave 1e's price list.
  - The design's and critique's details, not the user's rulings: a count takes only an item that holds more than one
    to a slot, Per slot or the Hacks bundle (so a count up to its Per slot keeps the row's one slot: torches at one a slot
    and a GM's Vial at Per slot 1 stay rows; a module's Arrows at Per slot 1 gives way to the shop's, the kind's item
    looked up only in the world and the system's packs); one row even past a slot (30 candles fill 3); counted
    rows stay the career's own, never merged (two careers' candles, two rows); 20 arrows are a stack the shot spends,
    and the kit's quiver is still skipped (20, not 40); on Knave 1e's price list careers still give the 2e Candles
    and Arrows (the careers table's own bundles); what matches nothing (the careers' other counted items) stays one
    item named as written, and the Guide says a world item with Per slot set turns it
    into a stack; a 1e gear row on the 2e price list takes the same fallback ("Candles, 5" Candles ×5, "Chalk, 10"
    Chalk ×10, "Rope, 50ft" Rope (50'); "Torches, 5" a Torch ×5 only while Torches per slot is above 1); existing
    characters are left alone.
  - The stack sale price (user, 2026-12-20, "fix the stack sale price"; flagged here for later until then): a bundle's
    price is for the lot, so each one sells for half its share: 10 candles bought for 5c sell for 2c, not 25c. The
    design's and builder's details, not the user's: an item's Price for (`system.priceFor`, null when not set) says how
    many the price buys; blank, a copy of a shipped bundle reads its gear pack's (`treasure.js` `priceForOf`,
    `shippedPriceFor`: the compendium source's pack, else the key in both gear packs, else the exact name for a
    pre-0.4.0 marketplace copy with neither, and only while it costs what the shipped item costs, so a re-priced copy
    reads 1; never written), any other item 1; Per slot never decides it (a GM's Pitons priced one at a time).
    Shipped on the 2e Candles and Chalk (10), Arrows and Sling Stones (20), the 1e Arrows, Sling Stones and Crossbow
    Bolts (20) (20) and Chalk (10 pieces) (10); left out elsewhere. `unitPrice` feeds `sellEach` and `treasureValue`;
    a sale still rounds down (3 candles fetch nothing, the 1e chalk is not for sale); two copies stack only with the
    same Price for as read (`stacksWith`), so an old copy joins a new one; the item sheet shows it after Per slot, the
    shipped number its placeholder, blank storing null; treasure values are kept to the hundredth of a coin.
- Lit lights shine on tokens (user, 2026-12-20: lighting a light item makes a light source on the character's token):
  a lit torch, candle or lantern lights its carrier's tokens, at any time of day, whatever the scene's darkness (user's
  answer, "Any time"). A torch reaches 40 feet, bright within 10; a candle 20, bright within 5 (Knave 2e p13); a
  lantern as a candle, p13 calling it candles in a case. A world switch in Configure General, on by default.
  - The design's and critique's details, not the user's rulings: Knave 1e gives durations only (p3), so a 1e world uses
    the same numbers, this system's choice the Guide states; the furthest-reaching lit light shows; the token's own light
    (Token Config, an effect) wins when it reaches as far, and is never changed; characters and NPCs shine (2e p53 names
    torchbearers), never an animal or vehicle (its row's flame only puts out one lit before); a broken light gives none,
    an Unusable one (wounded slot) still does, an emptied stack none; a light given, dragged or packed arrives unlit, one
    joining a matching stack takes its state; the burn reaches torches lit on Party members' unlinked tokens; vision is
    left to the GM (the Guide: Prototype Token Overrides for tokens placed from then on, Vision in Token Config for those
    already placed); torches flicker (core's torch), candles gently (flame), lanterns hold steady, warm colours. Not
    built: lantern shutters, candles blown out at a run, the dark's penalties.
- Defend rolls (user, 2026-12-20): the player rolls when their knave is attacked, in place of the attacker (Knave 1e p4,
  Knave 2e p7), behind the world switch `defend-roll` ("Players roll to defend", Configure Rules as Written under Combat,
  off by default, outside `RULES_PRESETS`). The user's answers: a steel-blue shield (`--kn-defend`) under Attack on the
  rail; the number in each book's own form (user, 2026-12-22, superseding the 2026-12-20 "Beat {10 + the attacker's
  bonus}" everywhere): under Knave 2e attacks p7's target number ("Meet or beat 12 and the attack misses.", keys
  `Target`, `TargetTip`; the card's `Beats`, `Meets`, `Short`: "15 beats 8", "13 meets 13", "17 falls short of 18"),
  under Knave 1e's p4's defense ("Beat 11…", `Beat`, `BeatTip`, `Beats`, `NotBeats`), the same odds (above 10 + b is
  11 + b or more). Under the ±5 advantage rule the attacker's edge moves the NUMBER, never the knave's roll (user,
  2026-12-22, ""12 reaches 12" … is garbage UI": advantage 13 → 18, disadvantage 13 → 8; `defendEdgeShift`,
  `defendOutcome`'s `edgeShift`, in `beat`, `target` and `theirs`, so the free maneuver is untouched); under 2d20 the
  edge stays in the dice; natural rolls mirrored, and under Knave 2e by the user's own ruling, "Reversed rolls should always make
  the adversary subject to weapon breakage and maneuvers": the defender's natural 20 is the attacker's unmodified 1
  (Break its weapon while `weapon-breaks-on-1` is on) and a total low enough that its own roll would reach 21 gives it the
  free maneuver. Knave 2e p7 gives only the reversal: never write as if the book covered naturals. Knave 1e follows p5
  (the defender's 1 is the attacker's critical hit, its 20 wears the weapon). The design's recommended answers, taken:
  the player rolls the damage on the card (or Roll its damage later), the GM may press too; players see the attacker's
  numbers; wear and breakage wait for the weapon owner's click; characters only; Not on the map for an attacker with no
  token; targets left alone; a monster's stat-block bonus goes in its weapon's To hit.
  - The window made plainer and sent by the GM (user, 2026-12-20, "This window is very confusing"): the Attacker never
    starts on another PC, and with no NPC present on Not on the map; a friendly NPC (a hireling, a companion) is never
    the default either (user's answer). The two hints ("Turn its modifiers round", "If the attacker would have
    advantage") are gone. The buttons read "Attacker has Advantage" and "Attacker has Disadvantage" and behave so (the
    attacker's advantage is the knave's disadvantage), in the order Attacker has Advantage | Straight Roll | Attacker
    has Disadvantage (user's answer). The GM pops the window up for a player from the dashboard, setting the edge (or
    leaving it to the player); there the GM picks the attacker and the player may change it (user's answer). The GM
    also sends it from an NPC's Attack window while the switch is on, "The point is to make the players feel like they
    are defending themselves".
  - The design's details, not the user's: the Attack window's box "Let the player defend" is the GM's, ticked by
    default, shown only while the Target is a character with a non-GM owner online (the hint names them); a button
    pressed with it ticked posts no attack card for those knaves, sends a locked request (this NPC's token, the weapon
    and way, the button as the attacker's edge, the modifier turned round, the Roll damage and ideal ticks) and rolls
    any other target as usual; a knave with no player online is attacked as usual. A request's window shows its reason
    and "The GM set this roll: Attacker has advantage" with one button, the whole row wide; off the request's scene the
    attacker falls back to Not on the map with the GM's numbers (a token the GM hid reads "Unknown creature"). The
    Requests page warns and sends nothing while the switch is off. The log reads the attack misses or hits. No step of the
    start (the user's one target, the attacker last faced, the nearest hostile, a foe in combat, the nearest NPC) is a
    player's character or a Friendly token; the Requests page lists Friendly NPCs last and never preselects one. A
    locked window also fixes the GM's modifier and the ideal weapon (the player only rolls); an attacker gone by the
    time the player rolls falls back to the request's numbers (its damage carries the weapon's Damage); a hidden token
    reads "Unknown creature" on the card too (`resolveChoice` uses `requestName`).
  - The design's and critique's details, not the user's rulings: the bonus is the attacker's `abilityBonus` for the
    attack's ability plus a weapon's To hit (as `attackRow`), the defender's d20 + AC − 11 (2e) or AC − 10 (1e), so the
    odds are exactly the attacker's own roll's (`defendOutcome`, probe part 46 checks every case); the list is
    `visibleTargets` less the dead, animals and vehicles and other modules' actor types, names by `tokenName` only (a
    hidden name stays "Unknown creature" in the card and its flags; a GM's card uses `cardName`, the name only when every
    player's nameplate shows it); Another attack's ranged line rolls what a ranged weapon does (DEX under the Homebrew rule, NPCs' too); it starts on the one target, the attacker last faced,
    the nearest hostile, then a foe in a started combat; each attacker's attacks are built when it is chosen (its equipped
    weapons, Improvised for a character, Another attack); the flags keep the base damage, `rollDamage` adds a crit,
    ideal or Damage once; a 1e crit only on a hit; the weapon buttons are refused on a forged card (the author must own
    the defender) and work once (marked first, `quality.js` `markWorn`).
- Natural attacks (user, 2026-12-20, "fix the monster natural 1 claw breakage", flagged while building Defend): a
  monster's claw or bite never breaks (Knave 2e) or wears (Knave 1e) on its natural 1, nor on a defender's natural 20.
  Neither book speaks of claws (2e p20, 1e p5): this system's reading, which the Guide states.
  - The builder's details, not the user's: a weapon's Natural attack box (`system.natural`), on any weapon, characters'
    too, its owner's to change like its damage; the bestiary's Bite, Claw, Touch, Sting, Pseudopod, Life drain, Fist and
    the Hireling's and Expert's Punch ship ticked, and Create NPC's punch; a monster's or mercenary's Weapon and the
    giant's Boulder not; a world copy of a bestiary actor made before reads the bestiary's by its item id, on every client
    (an NPC Create NPC made before, a person, companion, hireling or expert, keeps its punch's blank box); a power attack, a character's choice, still breaks one.
- A Knave 1e natural 20 that misses (user, 2026-12-20, the recommended answer taken): p5 never says a natural 20 always
  hits, so it must still beat the AC; one that misses every target is no critical hit, and the Attack card says only
  "A natural 20." (`rolls.js` `attackWith` `critMissed`, `KNAVERY.Roll.Natural20Miss`), as the Defend card already gives a
  1e crit only on a hit. With no target it reads as a hit, as the damage does.
- Dropped Items (user, 2026-12-20, "look at how [Vaults of Varn] handles dropped items ... it should go in the party
  folder"): a Dropped Items actor made ahead of time, in the Party folder. The user's answers: players drop and take
  with no GM (everyone owns it); a drop with no active scene still goes, under "No scene"; players' rows keep both
  Drop and Delete; the chat line goes to everyone. The builder's details: only the GM renames, deletes or edits its
  things; a drop asks nothing (it can be taken back); a whole stack drops; Take has no capacity refusal, as a drag.
- "PC: <name>" (user, 2026-12-20): a character's title bar with no player named reads "PC: Aldric", not core's
  "Character: Aldric"; the players' names form ("Alice: Aldric") stays.
- Text grows with Foundry's text size (user, 2026-12-23, after the kit picker's "very small" dice and slots; the user's go-ahead
  on the probe's mockups, "convert as shown"): every `font-size` in `css/knavery.css` is one of core's rem tokens
  (`var(--font-size-N)`, else N/16 rem), never a fixed px. Core sets the root from each user's Font Scale (16px by default,
  18px a step up: game.mjs `configureUI`), so a fixed 12px stayed small while core's text grew. At 16px nothing moved.
  The probe `fontscale` (`e2e-fontscale.mjs`) shoots the main windows at an 18px root, checks the default is unchanged
  and fails on any fixed px font size; its shots of a green run stay on the fleet's GPU box. Window widths stay fixed
  (the user's pick), but the kit picker's, 30rem, and since 2026-12-24 the actor sheets' (user, "Grow with text size",
  after Defend was clipped two steps up, the mockups at 16, 18 and 20px "as shown"): `actor-sheet.js` `textScale` reads
  the root at open and scales the character's 476 × 660 and the NPC's 640 × 780 (`NPC_SHEET_SIZE`) unless the caller
  gives a size; the character sheet's head (6.5rem, 104px) and vitals column (10.75rem, 172px) are rem to match. A
  sheet already open keeps its size when the Font Scale changes.
  The ability taglines (user, same day, "fix the tagline lines too"): a tagline breaks only between its items on even
  lines (`i18n.js` `keepItems`, helper `knKeepItems`: an item of up to three words in a nowrap `.kn-hint-item`, the
  hint `text-wrap: balance`), and the character sheet is 476px wide, not 440 (the user: "make the sheet 476px and put
  the defense back"; the defense number had moved beside the name for a day, faaaf96). The extra width is the
  abilities column's. Measured on the mockups: at the default size every tagline is clean; a step or two up only Knave
  1e's Charisma ("Persuasion, henchmen, blessings") splits one and two. The wording stays (edm00se's). Probe
  `fontscale` checks both editions at 16px and 18px: the defense where it was, no tagline of four words or more ending
  on a word or two alone.
- Readable on parchment (user, 2026-12-20, "fix anything else that is not readable on a light background"): the
  Wounded and Overburdened banners had white text and no fill; every banner now has one (`--kn-banner`,
  `--kn-banner-wound`, `--kn-banner-load`). The builder's details, from an audit against core's parchment (#dad8cd on
  average): the dark tokens no longer apply inside `.chat-message` (core's chat tiles are parchment with dark text in
  both schemes); text in the accents takes `--kn-accent-ink`, `--kn-amber-ink` and `--kn-gold-ink`, the bright ones
  kept for glows, borders and fills; the light `--kn-faint`, `--kn-peril` and `--kn-warn` are darker; the wounds number
  and an NPC's HP number stay ink over their fills; a row's equipped, lit and blessed controls are not dimmed; the
  sidebar's ownership marks take `--kn-own` from the nearest `.themed` surface. Aim for 4.5:1 on #dad8cd for text.
  Pictures too (user, 2026-12-21, "you can't read a white on transparent image on a parchment background"): Dropped
  Items wears the system's chest (white on a black square, as every icon in `icons/` and `art/game-icons/`), and core's
  white `icons/svg/*` (not `-black`) get a black tile (`--kn-icon-tile`) in the sidebar's and compendiums' lists, the
  combat tracker, chat cards and `.knavery` windows, and on the printed portrait (its own rule, kept in print). The
  canvas and the token HUD are left alone; no pack picture changed.
- Lighting uses one up (user, 2026-12-21, "when a player lights a torch or a candle the number of torches, candles or
  lantern oil uses should decrease by 1"; "a torch or candle with a zero count should not light either"). The user's
  answers: a lantern's oil is "Both", its own count (its Uses) and, empty, a refill from a flask in the pack; a light put
  out by hand is gone, lighting again takes another; the last torch or candle burns at ×0 and its row shows ×0 and Lit
  (the user's pick over hiding the ×0). The design's details, not the user's: the hazard die's burn puts lit torches out
  and takes nothing more; an empty torch or candle row goes once it is out; a lantern whose Uses were never set holds
  one fill (so a career's or shop's lantern lights once with no oil); a flask fills the lantern to its max; a flask is
  kind `oil` (the 2e Oil Flask, the 1e Lamp Oil (4 hours), anything named lamp oil, oil flask or flask of oil, never a
  lone "oil": careers carry olive, hair and linseed oil); the writes are `knNoLog` like a spent arrow's; characters and
  NPCs alike, both editions; existing lit stacks left alone (one free torch at most). Neither book counts lightings
  (Knave 2e p13: a candle 8 hours, a lantern a whole expedition, the burn puts lit torches out; Knave 1e p3 sells torches
  by the hour, candles and lamp oil by the 4 hours): the Guide calls it this system's house rule.
  A light that breaks while lit goes out (user, 2026-12-21, "Torches that are broken while lit should be extinguished").
  The builder's details: candles and lanterns too; a torch or candle row left at ×0 goes with it, as one put out; a
  broken light will not light until repaired; a lit broken one from before keeps its flame to be put out, no migration.
- The 2026-12-22 batch (the user's five asks, answers in brackets):
  - The defend card's maneuver line says why [the user's pick: show its number]: `defend.js` passes `maneuverLine`
    (`KNAVERY.DefendRoll.Maneuver`, "Its attack comes to {theirs} — 21 or more, so it also gets a free maneuver.");
    the tooltip explains the mirror and still calls it a house rule of this system (never p7's).
  - Roll with (the user: "Maybe the defense roll should default to AC but then have a drop box to choose an
    ability?"): the Defend window's `rollWith` select, Armor by default, or an ability for the opposed check both
    books reverse (2e p7, 1e p4's opposed saves); the target is 11 + the creature's level [the user's pick: always
    its level], typed in `abilityLevel` (prefilled from the attacker's token, editable), the attacker's edge moving
    the number as a defend already does. The box is labelled "Defend with" (`DefendRoll.RollWith`), each ability
    option carries the knave's own bonus ("Strength +2"), and an `<hr>` separates Armor from the abilities
    (user, 2026-12-22, same day). The builder's details: in ability mode the defender rolls d20 +
    `abilityBonus(key)` and `defendOutcome` takes `myBonus`/`check`; no attack, damage, way or ideal; no crit, wear,
    breakage, natural 20 or maneuver (a check is no attack, this system's reading, the Guide states it); the card's
    title is "Defend: {attacker}, {ability} check", its result CheckWins/CheckLoses with CheckTip/CheckTip1e; flags
    carry `ability` and `theirs`; a locked GM request keeps Armor (the select disabled).
  - The dashboard's buttons wear game-icons.net Lorc's Overdrive in place of the clipboard (the user named the
    icon): `icons/overdrive.svg` (a bare glyph, credited in `icons/CREDITS.md`), CSS class `.kn-icon-overdrive`
    (a `mask` with `background: currentColor`, so it takes the interface's colour) on the HUD button, the
    Actors-header and Settings-sidebar buttons, the scene tool and the dashboard window's title bar; the change-log
    macro keeps its clipboard (a document image, not the dashboard). The HUD buttons share the class
    `knavery-hud-button` (the dashboard button keeps its id).
  - The rulebook is easier to reach [the user's pick: a left-nav book button]: `rulebook.js` `syncRulebookHud`, a
    `#knavery-rulebook-hud` book button under the GM's dashboard button (with no book it opens Configure Rulebook),
    a player's alone atop the toolbar while a book is set and Players may read it is on, kept in step by
    `knaveryRulebookChanged` (no reload); the B key and the Settings-sidebar button stay. A Spreads PDF says so
    (the user: "Otherwise the GM or player scrolls and wonders why pages are missing"): a strip above the reader's
    iframe (`.kn-rulebook-spreads`, `Rulebook.Spreads`/`SpreadsOne`) naming the book pages on the sheet shown,
    updated as pages turn; hidden when the layout holds no spreads.
  - Hit points: take 5 or roll [the user's pick: +5 or +1d6 each level, replacing the edition's HP rule while on]:
    world setting `hp-take-5` (Configure Homebrew Rules, off by default, outside `RULES_PRESETS`; `rules.js`
    `takeFiveHp`). On, random creation's window and Level Up's ask Take 5 (ticked first) or Roll 1d6; the choice
    rides `createCharacter`'s `hp` ("take5"/"roll"/null) and the `generatePC` socket payload (validated GM-side),
    `rollLevelHp`/`rollHpForLevel`/`applyLevelUp` take `{take5}`, `hpRuleHint` says so, and the level-up card
    renders no roll when the 5 was taken. `regenerateCharacter` and Blank Sheet are unchanged (hp null rolls 1d6 a
    level while on). VoV2e was studied (its Take 5 is creation-only and ungated); no VoV name in shipped text.
  - The windows say what the buttons do (user, same day, "it would be cool for the player to see what advantage
    or disadvantage does to the roll"; picks: formula under each button, accent callout row): every edge button in
    the Attack, check and Defend prompts carries a small live second line (`rolls.js` `edgeSubs`, class
    `kn-edge-sub` on a `kn-has-sub` button), showing only what MOVES under the paradigm — ±5 in the roll on an
    attack or check ("d20 +4 + 5", `edgeSubTexts`, keys `Roll.Sub*`; the chosen weapon row's `data-hit-melee`/
    `data-hit-ranged` from `attackRow`'s `toHit`, plus the Modifier, live; `promptEdge` takes `hit`, a number or
    {melee, ranged}), the moving TARGET on a defend ("meet or beat 17 / 12 / 7", 1e "beat …", `DefendRoll.SubTarget`/
    `SubBeat`, in `update()`), and under 2d20 the dice themselves. The Defend window's "Roll its damage at the same
    time" is an accent-washed callout row with a die (`kn-defend-damage`). A locked request's single button gets its
    one subline; the tooltips stay.


## Foundry v14 gotchas met so far
- A CHECKED checkbox draws core's duotone FontAwesome glyph on BOTH pseudo-elements
  (foundry2.css: `:checked::before { content: "\f14a" }` AND `:checked::after { content: "\f14a\f14a" }`): a
  custom switch that restyles only `::before` still gets the 20px glyph painted over it once ticked. Clear
  `::after` with `content: none` too (`.kn-switch`; the user's screenshot, 2026-12-22, probe part 53).
- Core's LIGHT theme gives every input an inset glow (`--input-box-shadow: inset 0 0 6px …`,
  foundry2.css), which paints a faint SQUARE at the input's border box: a "naked" input (background and
  border stripped — the ability circles, the AC shield, the HP and wounds bars, the trait lines) must
  clear `box-shadow` too, not only on `:focus` (user's screenshot, 2026-12-22; probe part 51 checks it).
- An AppV2 Handlebars PART must render a single root element (`handlebars-application.mjs:172` throws):
  the rulebook reader's spreads strip beside its iframe broke every render until one div wrapped both.
- A user may be signed in in several tabs, and each tab is that user: `game.user.isActiveGM` holds in every tab of
  the active GM, a socket message for a user reaches all their tabs, and `userId === game.user.id` holds in each.
  A job meant to run once ran once a tab (a player's character made twice). Use `duty.js`.
- An AppV2 window with `height: "auto"` is capped at the screen by core's `.application` max-height, and its
  `.window-content` hides overflow: a long window clipped its rows and its Save footer. Give the long part
  `flex: 1 1 auto; min-height: 0; overflow: auto` (settings menus, 0.3.0). A `#name` key in a settings group
  is a section heading; a setting whose hint key is missing shows no hint (`settings.js`).
- Re-preparing actors after a setting changes: `reset()` (settings.js `reprepareActors`), never
  `prepareData()` alone, which applies Active Effects again on top (review #2).
- Dialog content ids carry the window's own `idp` (`foundry.utils.randomID()`): two dialogs can be
  open at once, and a `<label for>` resolves to the first matching id in the page.
- Notifications with names: pass the key and `{format: {...}}`, so core escapes the values.
- `system.json` `gmOnlyFields` makes the server refuse a player's write (gmNotes).
- An unlinked token's actor is built lazily (v14), during a preparation, after a page loads: core keeps the token's
  `_priorOverrides` from before, without the actor's token changes, so the first change after it compared with nothing
  and skipped the redraw (a hireling token's burnt-out torch stayed lit on a reloaded page, 2026-12-20).
  `KnaveryTokenDocument._onDeltaMaterialized` sets it to the overrides just built.
- `FilePathField({categories: []})` throws in init; use `type: String` with
  `filePicker: "folder"`.
- From 14.369 the server makes a create's documents in a `Promise.all` over new ids, so a create of several may return
  them out of order (part 50, now in e2e-combat, took the wrong rows by position, 2026-12-22): find them by name, never by
  position.
- On 14.368 to 14.370 core hands every document made without `ownership` the same initial object, so an
  `updateSource` into `ownership` leaks into later documents. Replace `this._source.ownership` with a new
  object instead (the Actor's `_preCreate`).
- Pack YAML must carry `folder: null`, `sort: 0` and `ownership: {default: 0}`
  on top-level documents. Otherwise the first world launch migrates the pack
  and the build guard reports drift.
- Loading compendium documents is slow on the CT (≈0.6 s each). Use pack
  indexes for lists.
- Pack text must survive a world launch unchanged: StringField trims, so a journal
  page whose HTML opened with a newline came back without it, and the pack build
  guard (and the probe fleet, whose setup starts the app before the deploy) reported
  drift on every server. The generator trims the guide HTML (2026-11-13).
- A module may add its own Actor types to a Knavery world (Penny Dreadful's mini-game does), and Foundry
  builds every actor with the system's Actor class. Core calls `getRollData()` for every actor while applying
  effects (`client/documents/actor.mjs:238`), so code that reads `system.abilities` and the like must check
  for `character` or `npc` first: `getRollData` threw "Failed data preparation" for each foreign actor
  until 2026-12-19, and `_preCreate` gave one Knave's NPC defaults (the monster icon, an "hp" bar; a hostile token too, but
  that is also core's default), and the change log posted a card when one was renamed.
