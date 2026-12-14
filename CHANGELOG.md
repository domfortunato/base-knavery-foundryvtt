# Changelog

## 1.0.0

- **The Party folder.** The Actors sidebar has a folder named Party, made once at the Game Master's login. Only
  the characters and NPCs in it (subfolders too) appear on the Dashboard's Party, Time and XP pages. A new
  character is filed in it; the GM drags hirelings, companions and other NPCs in. The Party page says so, and
  offers to move in player characters filed elsewhere.
- **Players can read each other's sheets.** A new character is Friendly and Observer for everyone, so other players
  can open its sheet. Only its owner can roll from it. A world's existing Limited characters are raised to
  Observer once.
- **Show to all** under every sheet's portrait: the GM on any sheet, a player on their own. Everyone sees the
  picture; the name shows only to those who can open the sheet.
- A character carrying a lit torch, candle or lantern shows a flame on its sheet's tab rail; clicking it opens the
  Inventory page.
- **One starting level** for every new character, on the Dashboard's Toggles page, in place of the lowest and
  highest creation levels. The Create Character window says which level a new knave starts at.
- Creating a character ends with Char Gen Mode off, for a Blank Sheet too. Level Up needs only the XP, not Char Gen
  Mode.
- A character sheet opens tall enough for the whole Knave page, Die of Fate and footer included, however it is
  opened.
- A Game Master with the world open in two browser tabs no longer gets each job done twice (a player's new
  character, relayed damage, combat rounds, morale prompts, change-log cards). One tab of each user does them.
- Fixed: rebuilding a table from your book could empty it if the write failed partway. The new rows are now written
  before the old ones are removed.
- Fixed: changing only the spell rule in Configure Rules as Written left each knave's daily spell limit as it was until the
  sheet was recomputed for another reason. It now updates at once.
- Fixed: switching "Coins take slots" in Configure Inventory only redrew open sheets; every character and NPC kept
  counting its coins the old way. It now recomputes them at once.
- Fixed: Create NPC posted a change-log card when it named a new person or hireling.
- Fixed: a tag with an icon (Blessed, Lit and Treasure on Inventory rows, a career's effects) let its word sink out
  through the bottom of its box. The icon and word now sit centred.
- Fixed: the Sloop, the Caravel and the Galleon, ships with crews of 10 to 200, were pictured as a canoe, and so was
  the Fishing Boat, the Rowboat and Knave 1e's Raft. The ships now show a sailing ship (Galleon, by Lorc), the
  Fishing Boat a small fishing sailboat (Sinagot), the Rowboat a rowing boat (Boat Fishing) and the Raft a raft (the
  last three by Delapouite), all from game-icons.net, in both price lists and their Marketplace aisles. A copy
  already in a world keeps its old picture.
- The portrait picker's Icons gallery has a **Vehicles** folder: 24 game-icons.net pictures of ships, boats, carts,
  wagons, a chariot and siege engines. 288 icons that do not suit a medieval fantasy game left it: modern things
  (phones, fast food, national flags, suitcases), sci-fi (Bubble Field, aliens, lasers), pop-culture jokes and
  interface symbols. The bestiary's Purple Worm, which showed one of them, now shows a giant worm.
- Fixed: on a narrow NPC sheet a field could wrap onto the next line without its label, and a long knave's name
  was cut off in Belongs to and Employer. Each label now stays beside its box, those two boxes take the rest of
  their row, and a hireling's Employer with no one chosen reads "No one yet" rather than a dash.
- **Who plays it, named.** In the Actors sidebar a star marks each actor a player owns; the Game Master sees the
  players' names beside it. A sheet's title bar names its players ("Alice: Mule" in place of "NPC: Mule"), and the
  Party page names an NPC's players too, those of the knave it belongs to or works for when no player owns it.
- **Create NPC in two steps.** First the five kinds; then a window for that kind with its name, its own choices and
  the party member it goes with (Back returns to the kinds). Any kind can be assigned to a knave: it goes in the
  Party folder and its sheet names the knave (Employer, Companion of, Belongs to or Assigned to).
- **"1e sheet" or "2e sheet"** in a character sheet's footer: the edition whose creation rules made it. Characters
  made before 1.0.0 show neither.
- **Shared slots.** Knave 2e lets a group of small items that fit in one hand share a slot. Click a gear row's slot
  number to put it in the slot of the row above; the rows show the same number, joined by a bracket, and count as
  one slot. Click again to give it its own slot back. Plain gear only (never weapons, armor or spellbooks), on every
  sheet with an Inventory, and not offered in a world playing Knave 1e, which bundles only identical items.
- **The Party page shows more:** AC right after HP (amber while changed for now, its own AC in the tooltip),
  rations carried (a loaf of bread, red when a knave has none) and a line of the abilities' bonuses. Wounds wear a
  broken heart, there and on the sheets.
- **The Game Master's Dashboard opens on the Party page.** On its Toggles page, **Rescan folder** is a button on a
  line of its own.
- **"More below."** When a window's text runs past its bottom (a sheet, the Attack window, any of the system's
  windows), a round arrow bounces over its foot; click it to scroll down. Windows that used to cut their last rows
  now scroll.
- **Melee or ranged weapons.** A weapon's Attack can now be melee, ranged, or both (a dagger, a hand axe). Attacking
  with one, the Attack window asks **Attack as** Melee or Ranged, each with its ability and bonus, starting on the way
  last used; thrown, it spends no ammo and the Game Master says where it lands. The Knave 1e shop's Dagger and Spear
  ship as melee or ranged, a house change.
- **Homebrew Rules**, a new Configure window for the table's own rules, off unless ticked and working in any world:
  - **DEX adds to AC without armor:** every point of DEX adds 1 to a character's AC while no armor, shield or helmet
    is worn, up to AC 18;
  - **DEX for ranged attacks** in place of WIS, with the abilities' lines to match (only one of the two DEX rules can
    be on);
  - **Weapon To hit and Damage modifiers:** boxes on every weapon's item sheet, relics' too, that only the Game Master
    fills, added to the attack and the damage (never below 0) and shown in the weapon's tags.

  This system's two house rules, Hard-mode wounds and Ranged attacks use up ammo, moved there from the Rules window
  with their settings kept, so ammo stays on.
- **Configure Rules is now Configure Rules as Written:** the books' rules, Knave 1e, Knave 2e or a mix.
- **AC up or down for now.** − and + under the shield on every sheet change the AC for a while (a spell, cover, a
  ruling), as typing a number over a character's armor already did; the arrow puts it back. On an NPC the box keeps
  its own AC and the AC for now shows under it in amber.
- **The thumb rail hangs on the left.** Sheets and the Game Master's Dashboard now hang their page tabs off the
  window's left edge. Each player and the GM can move theirs to the right in Configure General (Thumb rail side), a
  choice of their own. Near the screen's edge the rail still moves over to stay in view.
- The portrait picker's "Portraits" tab is now named for its artist, Jon Aspeheim, like the others. A tab name that
  does not fit takes two lines in smaller type.
- **Portrait galleries in Configure Creation:** a box for each gallery, all ticked by default; untick one to hide it
  from portrait pickers and random portraits. They are the same switches as the Dashboard's Toggles page.
- **Maneuvers and stunts** in the Guide. Rolling and Fighting says how to try one, under Knave 2e or Knave 1e: a
  check of the ability that fits, with the foe's score (or a monster's level) as the Difficulty. The Combat page
  shows the Game Master how to roll a monster's. Under Knave 2e, hovering an attack card's "21 or more: a free
  maneuver as well." line says no roll is needed: the attacker says what they do, and the GM agrees.
- **Post to chat** for any item: open its description on the Inventory page, or its item sheet, and press Post to
  chat. A card shows the table its picture, type, tags and description; secret text in the description stays out,
  and the chat's visibility setting decides who sees it, as for a roll. Only the item's owner and the GM can post
  it.
- **Relic blessings.** A relic's item sheet has a Blessing line for what its patron gave. Once it is written, the
  relic's row on a character's Inventory page gets a switch, and an active one is tagged Blessed. A knave can have
  as many blessings active at once as their CHA (Knave 2e p4, p32): the Inventory page counts them, and switching
  one on past CHA is refused, for the GM too. If CHA drops below the count, the count turns red and nothing
  switches off by itself. A relic given away or moved to another sheet arrives switched off, its Blessing kept.
  Knave 2e (p32) chooses blessings each morning; the switch works at any time, and its tooltip says so. Post to
  chat shows a relic's Blessing.
- **Animals and vehicles carry gear.** A mule, a horse, a cart or a boat reads "carries N slots" in the
  marketplace. Bought, it leaves the knave's Inventory for a sheet of its own (an NPC of the new role Animal or
  vehicle) with that many slots, filed in the Party folder: the knave's players own it and everyone else can read
  it. Drag gear onto it and back (it carries what it gets and never wields or wears it); loading it past its
  capacity is allowed, and its count turns red. Its Belongs to is the GM's to change, and its owners follow. Only
  the GM sets its slots, crew, speed and role: its owners find those fields locked, and a player cannot make another
  NPC an animal or vehicle. Its HP start blank for the GM to set. A row bought while no GM is online waits on the
  sheet with a Lead out control, its capacity, crew and speed locked to the GM there too. Create NPC gains an Animal
  or vehicle choice: the GM picks one from the price list (or their own transport items) and the knave it belongs
  to, and gets the same sheet with no coins spent. Animals that carry nothing (a dog, a goat) stay rows. Knave 1e's
  price list gives no capacities (p3), so its pack beasts, horses, carts and boats take those of the nearest Knave
  2e entries (p38): this system's own mapping. Only a GM changes any NPC's employer now.
- **Let it go.** An animal or vehicle that was sold, died or was left behind has a Let it go button on its sheet. After
  a yes it leaves its knave, the Actors list and every map. Its owners may only once it carries nothing; the GM may at
  any time, its load going with it. The GM is whispered who let what go, to settle any coins.
- **A hurt mule.** Until the Game Master sets an animal's or vehicle's Max HP, damage and fatigue change nothing,
  and its damage card says so. After that it loses HP only (no wounds, no tripled direct damage) and dies at 0, its
  load still on its sheet. Animals and vehicles never test morale and do not count toward a side's breaking points;
  a side's leader is picked from them only when the GM chooses one. Carouse and Forage leave them out, and Fatigue
  lists them unticked. Dropping gear on someone else's animal or vehicle offers it to them, and the Give window
  lists them under "Animals and vehicles".
- **The Marketplace on NPC sheets.** The Game Master can shop for any NPC, and a player for an NPC they own, such
  as their mule. What is bought lands on the NPC, and the knave it belongs to pays (a mule's Belongs to, a
  hireling's employer); an NPC that belongs to no one can only be given gear with the GM's free Take. An animal or
  vehicle bought onto an NPC stays a row there.
- **Ranged attacks use up ammo**, a house rule of this system (neither book counts shots), on in every world and
  switched off in Configure Homebrew Rules. A bow shoots arrows, a sling sling stones, a crossbow bolts: the Attack window
  shows how many the knave carries, each shot takes one from their own Inventory (never a mule's), and the card
  says how many are left. With none at hand the shot still goes, the card says so, and the GM rules. An emptied
  stack stays at ×0 so its + can bring arrows back. NPCs shoot freely. A ranged weapon's item sheet and Create Item
  have an Ammo field: pick a kind, or type the name of your own ammo (Darts) and carry a stack of that name.
  Knave 1e's Weapons aisle adds Sling Stones (20) and Crossbow Bolts (20) at 5 copper, this system's additions
  (the first edition sells arrows only). An attack now runs only for the actor's owner and the GM. A new knave
  whose Knave 2e kit has a sling now starts with 20 sling stones (a crossbow, 20 bolts), a house change; a bow
  still brings a quiver of 20 arrows. Knave 2e (p4) offers that quiver to every knave who can carry it; giving it
  with a missile weapon, which handed slingers arrows, was this system's own reading.
- **What a mule carries counts**, by house rules of this system (the books do not say). A knave's Inventory shows
  the animals and vehicles that belong to them on a line of its own, "With you: Mule 12/50" (red when loaded past
  what it carries), each opening its sheet. A rest with no ration in the knave's own pack eats one packed on their
  mule or cart, if the resting player owns it, and the rest card names it. Treasure carried by any NPC in the Party
  folder (a mule, a porter) shows on the XP page's Treasure brought back once a knave who helped is ticked, and is
  shared out as the knaves' own. Arrows on a mule are never shot, and a relic loaded onto one is switched off.
- Fixed, from a review of the whole system before 1.0.0:
  - With the chat set to In character, every roll and item card floated over the token in a speech bubble holding
    the whole card. Cards now go out public in that mode.
  - Level Up, Sell, Wear armor and a spellbook's Cast could each be opened twice and done twice (two levels, paid
    twice, two pieces worn). One window at a time now, and each checks again before it acts. Level Up with nothing
    ticked warns instead of picking at random: Random is its own button.
  - Create NPC: Enter in the second step's fields went Back instead of creating the NPC.
  - A hotbar macro could cast from a spellbook on someone else's character. Casting, like attacking, is now the
    owner's and the GM's only.
  - A weapon's Ammo field showed a kind's internal name ("sling-stones") and stored a typed "Sling Stones" as your own
    ammo. It now shows and offers the names, and stores the kind.
  - A mule's owners did not follow when the GM changed who owns its knave. They do now.
  - An NPC whose knave had been deleted lost its Employer or Belongs to at the GM's next edit of its sheet. It now
    reads "A deleted character" until the GM chooses another.
  - Change-log cards reached everyone who could read the actor's sheet, so with 1.0.0's Observer default every
    player saw every other knave's coins and gear change. They now go to the actor's owners and the GMs.
  - The XP page's Select all ticked the knaves without showing their treasure in Treasure brought back.
  - A player's Rally for their hireling in a running fight failed after its window. It now works.
  - Treasure already counted for XP stacked onto the same treasure not yet counted (and items of different prices
    or kinds onto each other). They now keep their own rows.
  - Roll Character on an existing sheet kept its old "1e sheet" or "2e sheet" mark. It now takes the world's current
    edition.
  - A career dropped on an NPC's sheet was added to it. It is now refused.
  - Dragging an item from an actor in a compendium onto a sheet removed it from the compendium's actor.
  - A negative AC typed on a sheet was kept. It is now 0, as with the − button.
  - Quick clicks on the HP, wound and stack buttons, or a feature's track, could lose a click. Each now counts.
  - The table importer closed with nothing done when the table name was blank. Import now waits for a name.
  - The "more below" arrow missed a page turned without a redraw. It now looks again when a page turns.
  - Dragging a row near a shared slot could land it in the wrong place.
  - A player could mark someone else's requested roll as done from a forged chat card.
  - A character left at -1 HP (a Knave 1e death after a switch to wounds) took an extra wound from the next hit.
  - The welcome window, README and listing said "more than 2,900" art assets; 2,679 ship since the icon clean-up,
    so they now say more than 2,600.
  - Knave 1e's Sling Stones (20) and Crossbow Bolts (20) carry a one-line notice that they are this system's
    additions, and LICENSE.txt and the Market 1e Weapons aisle list them, with the Dagger and Spear, among the
    changes made to the first edition.
  - Translators: a few more messages take plural forms ("1 coin", "1 row"), and several lines built from pieces
    (the Party page's abilities, an item's quantity, the attack line) are now whole sentences in the language file.

## 0.4.4

- Knave 2e PDFs purchased from DriveThruRPG now import correctly, as the itch.io PDF does. The "Spreads" PDF, which
  sets two pages side by side, now builds every table, and the rulebook reader opens it at the right page. The
  "Pages" PDF already worked as of the 0.4.3 release; it is the same file as the itch.io PDF. The page offset stays
  6 for all three.
- Building tables from the book: renaming a table you edited now lets you rebuild it. When you build tables from
  the book again, the review lists your renamed table with an unticked box. Tick it and build: the system then rolls
  on the book's table, and yours stays under its new name. Until you do, the system keeps rolling on yours.

## 0.4.3

- **Validated for Foundry 14.371.** Tested on Foundry 14.371, 14.370, 14.369 and 14.368. Minimum version for install is 14.365 and later.
- Fixed: on Foundry 14.371, building tables from your Knave 2e PDF stopped with an error after reading the book, and no tables were built.

## 0.4.2

- The welcome window says which edition a world plays more plainly: "This world plays Knave (first edition)."
  In a Knave 1e world, the box for the rulebook PDF now says that uploading your Knave 2e PDF builds its tables
  and switches the world to 2e rules.
- The welcome window's Made for Knave logo sits at the foot of its column, by the Close button, no longer behind
  the licence titles.

## 0.4.1

- Fixed: on Foundry 14.365 to 14.369, every world launch logged a migration error for each compendium entry
  (the bestiary, the macros, the Guide…). The compendia now say they were made for the oldest Foundry build the
  system supports, so every supported build loads them cleanly.

## 0.4.0

- **Ready for translation.** The interface and the Knave 1e rules the system ships can now be translated, and
  translators are welcome: `TRANSLATING.md` explains how to send a translation or publish one as a module.
  - Plurals follow each language's rules (Polish has three forms, for example), lists read the language's way
    ("Alice, Bob and Carol"), coins and XP use the language's thousands separator ("1,234 coins"), and a label and
    its number sit in one translatable phrase ("Slots 3 / 10").
  - The system finds its tables, items, market aisles and Guide pages by a hidden key as well as by name, so a
    table or compendium entry in another language still works, and a translated Knave 1e starting-gear table still
    gives the right items.
  - The table importer has **Use as**: a pasted table under any name can stand in for one of the system's (a
    Careers table in your language, for example).
  - `babele-template/` lists every translatable compendium entry (the Guide, gear, bestiary and the Knave 1e tables
    and spells) for a Babele translation module.
- The Game Master's Dashboard's Random page is now **Dice**. Its hazard dice, and the Time page's clock, always
  show: the "Hazard dice on the Random page" switch is gone (Configure General and the Toggles page).
- The Printing settings have their own window, **Configure Printing**, out of Configure General.
- Removed: the "Knave 1e random ability raises" switch under Advancement. Level Up's Random button raises three
  different abilities at random in every world.
- Wording: "Game Master" in titles and at the first mention, "GM" in hints and tooltips.

## 0.3.0

- For the probe fleet: `dev:fresh`, a story in a world no Game Master has opened: it plays Knave 1e as written,
  gets the GM's own book, builds its tables, takes the offer and switches to Knave 2e, and checks what the switch
  leaves alone.
- **The Guide, rewritten.** Ten pages, each titled with its reader: Start Here (GM); Your Knave and Rolling and
  Fighting (players); then the GM's Rules, Settings, the Game Master's Dashboard, Your Rulebook and the Tables,
  Characters, NPCs and Monsters, Combat, Damage and Morale, and Items, Careers and the Marketplace. Every page
  opens with where the thing is and what to click, names windows and buttons as they read on screen, and links
  the other pages. **Open the guide** lands a player on Your Knave and the GM on Start Here; every Configure
  window, the dashboard's rail and the Settings sidebar have a Guide button that opens their own page.
- **The printed sheet is one page**, on A4 and US Letter alike, in both editions: the head (portrait, name, level,
  title and XP, then careers under Knave 2e or alignment and background under Knave 1e), the six abilities with
  their defenses, a vitals strip (AC, HP, wounds, coins, spells cast today as tick boxes), one numbered row per
  slot with coins after the gear, empty slots as pencil lines and wounds marked from the bottom (an item in a
  wounded slot is struck through as Unusable), the traits as a compact grid, career features without their
  descriptions, a Spells list with a box per book or scroll, the backstory (six lines at most) and Notes ruled to
  the foot. Knave 1e weapons and armor print their quality as boxes to pencil in wear. The footer carries the
  short disclaimer and the Knave 1e CC BY credit. The old Saves block is gone.
- **Printing settings** under Configure General: paper (Auto, A4, US Letter), text size (9.5 or 10 pt), and
  whether career features, the backstory and the ruled lines print. The sheet stays one page at every choice.
- **Create Item** (Game Master): in the Items directory and on the dashboard's Marketplace page. Pick a kind,
  weapon, armor, gear or tool, potion, relic, spellbook or chaos spellbook, and its fields come filled in for
  your price list: the die by hands and reach, armor points by type, slots, a price band, the magic, relic or
  potion badge, and under Knave 1e attacks its quality. Roll beside the name or the effect draws on the tables
  you built from your own book (Weapons, Tools, Miscellaneous Items, Books, Clothing Items, Treasures, Potions
  with their textures, tastes, colors and ingredients, Item Traits, Materials, Symbols and Domains, the spell
  formulae); a table you have not built yet says so in the Roll's tooltip. Create puts the item in the Items
  directory, in a character's or NPC's inventory, or on one of your marketplace aisles, and opens its sheet.
- **A rest eats a ration** (the stack with the fewest left), and says so; an empty pack is said too.
- **A new knave always has a name:** when the Names table is still a shell (a Knave 1e world, or a 2e world before
  its book is built) the system's own list of names steps in. No more "Nameless Knave".
- **A quiver of 20 arrows** comes with a missile weapon in the Knave 2e starting kit.
- **Spells:** under Knave 2e a book may be cast below INT (a level prompt), and every cast card carries the
  save line: 2e a check against 11 + level (halved, or ended by 10 over); 1e INT against the level.
- **The GM may give a third career** (Knave 2e career training); players stay at two.
- **Companions:** Create NPC makes a companion of a knave (half share of XP, no morale tests).
- **Carouse** (Random page, Downtime): a knave, a village / town / city, the night's cost and XP, the morning's
  CON check and the mishap from your table. **Forage** (Time page, travelling): a WIS check for d6 rations, and
  the watch ends.
- **Combat by side, both editions.** *Initiative* in Configure Rules is a choice: Knave 1e (one d6 a round, by
  side), Knave 2e (one CHA check between the sides' leaders decides who acts first, and the order holds for the
  fight) or Individual (Foundry's roll per token). Under a side rule the Combat Tracker lists Player characters
  and Enemies under two headers, the acting side lit, with a tick per row for who has acted (cleared each
  round) and a **Next side** button; no side numbers show. The leaders are the party's highest CHA and the
  enemies' highest level unless you pick them. The old "Knave 1e group initiative" switch is gone.
- **The Damage page is now Combat:** the running round and acting side, Roll initiative by the rule, Next side,
  *They are surprised* / *We are surprised* (round 1 without a roll, with the +5 reminder), Mark selected
  defeated, Morale and Rally for the selection, the leaders, and **hazard presets** (falling, fire, on fire,
  freezing, lightning) that fill the damage box. Direct damage hides under Knave 1e.
- **A fall marks the tracker.** Dead marks the combatant defeated with the overlay; a Knave 1e character at 0 HP
  is Unconscious; healing takes both off again. Your own skull always wins.
- **Knave 1e attacks hit only above the defense** (an equal total misses), and the Attack window offers an
  **Ideal weapon** tick (+1 damage die, at the GM's word). A ranged weapon shows the melee reminder.
- **Advantage follows the edition:** 2d20 under Knave 1e, ±5 under Knave 2e, now in Configure Rules.
- **Morale by edition:** no first-casualty card and no Rally under Knave 1e; a side's leader falling is a breaking
  point in both.
- **The dashboard's Toggles page** holds the players' switches and gains two (Players may read the rulebook,
  Hazard dice on the Random page), one switch per **portrait gallery** (Yours, Portraits, Lydia Comer, Tlomdev,
  Icons: a gallery that is off leaves the portrait picker and the random portraits) and **Random portraits
  from:** any gallery that is on, or one named gallery, with your own folder's path and a Rescan. Your folder no
  longer takes over random portraits silently whenever it has files; choose it as the source instead.
- **A Marketplace page on the dashboard** (a stack of coins on the rail) holds the aisles, their rows and
  prices; the separate Marketplace Manager window is gone.
- **Configure windows that scroll, align and say less.** Every Base Knavery Configure window scrolls its rows
  under a Save button that stays in reach; a checkbox sits on its label's line; a thin rule separates the
  rows; every choice fits its box ("Knave 1e: …" / "Knave 2e: …"); a hint is one short sentence or absent.
  The Rules window has section headings: Creation, Hit points, Death and healing, Spells, Combat, Money,
  Advancement. *Hazard dice on the Random page* moved to Configure General (it is not a rule).
- **Configure Inventory has a Hacks section:** Rations per slot (now any number up to 10) and the new
  **Torches per slot** (1 to 5). Candles and arrows keep the books' own bundles: 10 candles and 20 arrows
  to a slot.
- **One text size.** The per-player "Text size in Base Knavery windows" setting (0.1.1) is gone; every Base
  Knavery window has one size. For bigger text use Foundry's own Font Size (Configure Settings → Core →
  Interface Configuration).
- **Dashboard section headings** are small caps on a rule, sized like the item sheet's, instead of core's
  page-sized headings.
- **A hazard card pressed twice** asks "Roll for spoiled rations again?" (or Burn, or Fatigue) instead of
  "Damage already applied".
- **The welcome window's notice** (unofficial, fan-made) is set in italic; the README and the Foundry listing
  follow.
- Two tooltips said wounds fill slots "from the top"; they fill from the bottom up, as the sheet does.
- **The Dungeon and Travel hazard dice** head the Random page too, as plain buttons (the Time page's End
  turn / End watch still rolls them and moves the clock).
- **The Random page grows:** Activity and a Surprise shortcut (it sets up the closest PC's WIS check on Requests) join
  the encounter rolls; **On the fly** rolls a Monster or a quick NPC (name, personality, profession,
  detail in one card); **Downtime** rolls a Carousing mishap. All from your Knave 2e tables, whispered.
- **The dashboard's title bar names the page** ("Game Master's Dashboard: Party"), and its rail has a
  **Guide** button that opens the Base Knavery guide.
- **Show to players** sits in words on the rulebook's title bar for the GM, no longer in the ⋮ menu.
- **The portrait picker's credits link** to each gallery's page (game-icons.net for the icons).
- **The dashboard's Dice page is now Random**, with an **Events** section: weather, travel and delve
  shifts, signs, city events and disasters, each rolled (whispered to the GM) from the table built from
  your Knave 2e book; a button stays off until its table exists.
- **Difficulty guide** under the Requests tab's Difficulty: 0 to 10, 5 for most tasks; against a creature,
  its ability score or level; the situation sets the edge (Knave 2e p7, Knave 1e p2, in our words).
- **The Game Master's Dashboard** opens from a big button at the top of the left toolbar (the GM's
  only; the toolbar moves down for it). Its pages are on a thumb-tab rail off the window's edge, as on
  the character sheet, in place of the tab strip, and the players' switches have a page of their own
  (**Toggles**), apart from Tables.
- **Requests set the edge:** the dashboard's Requests tab has an Edge choice (the player chooses,
  Disadvantage, Normal or Advantage). A set edge leaves the player one button, "The GM set this roll";
  the card and the results list say which. **All** beside Who ticks every character (or none).
- **Generate a spell** (Knave 2e p27), at the GM's request: on the dashboard's Requests tab choose
  *Generate a spell* and the characters. Each player's window rolls a formula and its words (wizard
  name, quality, effect, element, form); they may roll one word again and adjust the wording, then add
  it as a spellbook, its effect left for the player and the GM to agree. A card shows it, and the
  request's result reads the spell's name. The tables come from your Knave 2e book (the table builder)
  or the table importer; the window names any that are missing.

## 0.2.0

- **Knave 1e out of the box.** A new world plays Knave first edition as written; Knave 2e comes with
  your own book; any rule can be mixed. Settings → **Configure Rules** (the old Hacks window) opens with
  a Rules choice, Knave 1e, Knave 2e or Custom, that sets every rule below it:
  - Ability scores: 1e's lowest of 3d6 for each, then swap two if you like (a window shows the six
    rolls), or 2e's 3 points.
  - Starting kit: 1e's rolled armor and gear, two rations and a weapon of your choice (a window asks),
    no coins and no spellbook; 2e's two careers and coins; or the careers plus the 1e gear tables (what
    the old starting-gear hack did).
  - Death: 1e's unconscious at 0 HP and dead below it, with no wounds (the Wounds bar and the Direct
    damage button go), or 2e's wounds.
  - Healing: 1e's d8 + CON after a night's rest and a meal, all HP in a safe haven; or 2e's.
  - Spells a day: 1e's any number, each book once (a spell card's level is the caster's level); or 2e's
    as many as INT.
  - First-level and level-up HP, the XP ladder, group initiative, Alignment and Background, and the
    spell list follow the choice too.
  - A world made before this version keeps the Knave 2e rules it played: at the first Game Master
    login, every rule it never set is written with its 2e value. (A player who logs in before any GM
    sees the 1e defaults until then.)
  - Building tables from your Knave 2e book now asks: "Switch this world to Knave 2e rules?" Characters
    you already have keep their numbers and items either way.
  - In a 1e world, Personality and Mannerism (2e tables) stay hidden until their tables are built.
  - Attacks: 1e's quality and critical hits, or 2e's breakage. Under 1e a weapon has 3 quality and armor
    1 to 7. A natural 20 rolls one more damage die and puts a **Wear armor** button on the card for each
    target hit: the target's owner (the GM for a monster) picks the piece that loses a point. A natural 1
    costs the weapon a point. At 0 the item is destroyed and marked Broken; the item sheet's **Repair**
    restores it at 10% of its price a point, from the owner's coins. There is no power attack and no
    free maneuver at 21+ under 1e. A worn item shows "Quality 2/3" in the inventory.
  - Prices and wages: 1e's price list in copper, or 2e's. A new compendium, **Gear & Prices (Knave 1e)**,
    holds every item on it, and the shop shows its aisles (Weapons, Armor, Gear, Food, Animals &
    Transport, Clothing); Lodging & Meals and Buildings are there too, hidden until the GM shows them in
    the Marketplace Manager, and buying one only takes the coins. Starting gear and the weapon choice
    come from the 1e list. Create NPC offers 1e's ten henchmen at their daily wages, and the Time tab's
    **Pay** settles every day owed. A hireling's sheet says whether the wage is by the month or the day.
  - Coins per slot: 100 (1e) or 500 (2e).
  - The ability taglines in a 1e world: CON "Resisting poison and sickness, item slots, healing", INT
    "Lockpicking, alchemy, resisting magic", WIS "...spotting illusions", CHA "Persuasion, henchmen,
    blessings". A 2e or Custom world keeps the 2e lines.
  - XP for treasure: off in 1e (XP for deeds), or 1e's designer's-note XP for gold at 1 XP per 100 copper
    (still Knave 1e); 1 XP per coin in 2e.
  - A world already on this version's rules gets the new ones in the edition its others play.
- **The welcome window** says which rules the world plays, how 1e and 2e fit together, and links the
  Knave 1e PDF on itch beside the Knave 2e book, though the 1e rules are built in. An **AI disclosure**
  says first that there is no AI art: Base Knavery ships with more than 2,900 human-made art assets
  (portraits, tokens and icons) and will never use AI-generated art; and no AI game text: no spell, item or
  monster description was written by AI (Base Knavery's code is written with the help of an AI coding assistant); the
  art's licences fold under it. A **Licensing** section lists each edition's licence as a folded bullet.
  The window is wider, in two columns (one on a narrow screen), and scrolls within the screen. Two knaves by
  Lydia Comer, used with her permission, stand as book ends either side of the title, facing it (her white versions on
  the dark theme).
  The README now opens with the welcome window's words, and `docs/foundry-listing.html` holds the
  same for the Foundry package listing: both are generated from the welcome's strings
  (`npm run build:readme`), and `npm run check` fails if they fall out of step.
  LICENSE.txt and the README now say the name Base Knavery is not part of the MIT licence: a fork
  that is shared needs its own name, marked Base Knavery™ on the welcome and in the README. The Made for
  Knave logo is a faint watermark behind the welcome's Licensing section. The first
  edition is called by its title, Knave.
- **The sheet footer** now reads "...for Knave (first and second editions)...".
- **A Party tab** on the Game Master's Dashboard: each player character's HP (unconscious or dead), wounds,
  slots used of the maximum, coins, lights (lit ones first) and spellbooks still ready today, with the
  spells left under Knave 2e. A name opens the sheet; the tab keeps up as the characters change.
- **Treasure:** a Treasure tick on every item. The XP tab's new *Treasure brought back* mode lists the
  treasure the chosen characters carry, adds any coins you type, and splits the XP evenly (Knave 2e:
  1 XP per coin); a companion takes a half share, noted on the card. Each item counts once.
- **Selling:** a coin icon on each Inventory row sells the item, or some of a stack, for half its price;
  treasure sells for its full value. It follows the player marketplace switch.
- **Repair** on every broken item: a hammer on the Inventory row and a button beside Broken on the item
  sheet. Free under Knave 2e attacks (the book has no repair rule); 10% of the price a point for a worn
  weapon or armor under Knave 1e.
- **Time and hazards** (a new Time tab on the Game Master's Dashboard): end a dungeon turn or a travel
  watch, and the world clock moves on 10 minutes or 4 hours and the hazard die rolls. The tab counts the
  turns, or the day and its six watches, and the watches of travel today; a box marks the party resting.
  - A fatigue, burn or depletion card carries one button, and nothing changes until you click it:
    fatigue deals 1 damage to the characters you leave ticked; burn uses up one torch from each lit
    stack and puts it out; depletion rolls a d6 for each ration and each 1 spoils. The party is every
    character a player owns.
  - While the party rests, fatigue is ignored. A fourth watch of travel in a day notes the CON check
    against 1 direct damage.
- **Light it:** torches, candles and lanterns have a flame toggle on the Inventory row, and a lit one
  says so.
- **Morale at breaking points:** in a running combat, a side's first casualty, half a side fallen, or an
  NPC left alone at half HP whispers the GM a card with a Roll morale button for the NPCs still standing
  (each once a battle). A failed morale test offers the leader's CHA check for a reroll, once per side a
  battle. Companions never test morale.
- **Backstory:** the Description page's Biography is now Backstory, with a word counter under it
  ("12 / 35 words", amber past 35). Nothing stops a longer one.
- **Alignment and Background** leave the Description page. Each has a Knave 1e switch in the hacks
  settings (off by default) that shows it on the Knave page, under the pronouns; new characters roll
  it only while its switch is on. Values already on a sheet are kept.
- **Item badges:** a small chit before each Inventory name marks weapons (sword) and armor (shield) in
  ink, and spellbooks, spell scrolls, magic items, relics and potions in the accent colour. A new Kind
  choice on the item sheet (Ordinary, Magic, Relic, Potion) marks any item; magic weapons and armor
  keep their own icon, glowing.
- **Wages:** a hireling's sheet names its employer. The Time tab lists each hireling's monthly wage and
  when it is due (a month is 30 days of the world clock); Pay takes the wage from the employer's coins.

## 0.1.1

- **Foundry review #2 fixes:**
  - Changing *Rations per slot* or the Knave 1e XP hack no longer adds a career's effects a second time.
  - The GM's notes are guarded by the server too: a player cannot overwrite them, even outside the sheet.
  - A career dropped onto a sheet follows the same rules as the career buttons (Char Gen Mode, two at most).
  - The Attack window's Target list shows players only the names the GM lets them see; a hidden name reads
    "Unknown creature".
  - A hireling's sheet shows its monthly wage, and an NPC's Description page shows its traits.
  - Names with `<` or `&` show as typed in notifications.
  - Under the Knave 1e initiative hack, a round a player ends goes to the first combatant who isn't
    defeated (with Skip Defeated on), and a player who reloads sees the same turn.
  - Editing one spell item from the rulebook no longer stops the Spells table from being rebuilt.
  - The portrait picker's Refresh button works more than once; the Import a Table macro has its icon.
  - Two windows open at once no longer share their labels' targets.
  - The guide, README and licence describe the current rules and the filled Knave 1e tables.
  - A release stamps the packs with its own version.
- **An improvised attack for everyone:** d4 with STR, no item and no slot, always in the Attack window. The
  Attack button is never greyed out now.
- **Wounds make items unusable.** A wound with no empty slot lands on the lowest coin slot or item and marks it
  Unusable (it was "drop it"): the table decides whether it was dropped or broken.
- Level, XP and Coins sit under the abilities, with a half-width XP bar; Slots sits under the HP and Wounds bars.
- Brighter glow on the ability rolls, larger defense numbers, and careers side by side on the Growth page.
- The character sheet opens just tall enough for the Knave page; the traits on the Description page are smaller and lighter.
- The HP bar turns gold when HP is below its maximum.
- The roll window: Roll with Disadvantage, Straight Roll (highlighted) and Roll with Advantage on one row, each
  saying what it does when hovered; the mode line is gone, and the modifier and checkboxes sit by their labels.
- The free-maneuver and power-attack notes on chat cards are dark teal and bold, readable on the card.
- **Create NPC** (Game Masters, in the Actors sidebar, replacing Create Monster): a monster from the bestiary
  with its HP rolled (a d8 per level, or level × 4); a person met on the road; or a hireling, mercenary or
  expert with the book's stat line and monthly wage. People get a random name, traits and portrait.
- **Spell items from your rulebook.** Building the tables from your Knave 2e PDF now also makes a spellbook and
  a spell scroll for each of the 100 spells, with its effect, in a world compendium "Spells (from your
  rulebook)". The Spells table links to the spellbooks, so random characters get the real item. A rebuild keeps
  any you edited. Scrolls are used up when cast.
- **Weapons and armor go to the top.** A new weapon lands under your last weapon, armor under your armor,
  spellbooks next, and other gear at the bottom. Rows you dragged stay where you put them.
- **Rations per slot**, a new Inventory setting (1, 2, 3 or 5; default 1, as both editions read).
- Blank Sheet is for Game Masters only. The name field says "Random if left blank".
- Labels in every Base Knavery window wrap without gaps.
- The Inventory's footer: the bottom rows are wounded and marked unusable or damaged first.
- **Compact attack cards:** each roll is one row (formula left, total right; click it for the dice), Hit and
  Miss are bold badges, and Damage is a small label on its row.
- The splats on the Attack button and the card's Apply button are red. A full HP bar is teal, matching Die of Fate's glow.
- **Rest asks first** (Knave 2e's healing rule): slept two watches and ate a meal brings HP back to full; in a
  safe haven one wound heals too. Spellbooks are ready again either way. A card says what happened. Campfire icon.
- **A Target list in the Attack window:** the tokens you can see on the scene, nearest first. "Hide other player
  characters" is ticked by default. The chosen token is targeted, and the card says hit or miss against its AC.
- **Random creation rolls the abilities** (3d6). Tick "Place the 3 ability points myself" to place them instead.
- **A blank sheet is built by the rules.** In Char Gen Mode the abilities hold to the level's points (3 at level
  1, +3 a level, no score above level + 2), with a counter under them, for the Game Master too. New dice roll
  max HP for the level and the starting coins (3d6 × 10). The careers line keeps a slot open until there are
  two, and a rolled career is never one the knave already has. A blank sheet starts with Foundry's blank portrait.
- The portrait's die is no longer hidden under its list button.
- The sheet's header fits the narrow window: Pop Out and Print are icons, so the menu and close stay in view.
- Careers show a tied scroll instead of the shattered heart; existing careers change over when the GM loads the world.
- A rule above the Biography on the Description page.
- The spell line reads "Spells left today: 2 / 2": each spellbook once a day, as many a day as your INT.
- **The Knave page, rearranged.** Level, XP (with its progress bar) and Coins sit in a band at the bottom; the head
  keeps the name, Careers and Slots. Level and XP are plain text unless Char Gen Mode is on.
- HP and Wounds change with + and − under each bar; their current values are no longer typed. Wounds − replaces
  the Heal Wound button.
- The failed-career hack is gone (Knave gives each character two careers, and that is all). Worlds that used it
  keep those careers as ordinary ones, and their petty items take a slot like any other.
- The thumb rail has an Attack button too, under the pages: the Attack window from any page.
- The d20 beside each ability is a little smaller.
- **A narrower character sheet:** as wide as the abilities and vitals. Inventory, Growth and Description fit one
  column, and dragging the sheet wider brings back two. Max HP, wounds, AC and the buttons read larger.
- **One Attack button** (with the damage splat) replaces the Attacks list: it opens a window to choose an equipped
  weapon, Disadvantage, Normal or Advantage, a modifier, damage in the same card and a power attack.
- Ability scores above 0 stand out in gold; zeros sit back.
- The welcome window's intro is lighter, Knave 1e's CC BY 4.0 licence has its own notice with a link and the
  changes made, and the sheet footer says Base Knavery is an unofficial fan-made system for Knave Second Edition.
- The welcome window opens each time a Game Master loads the world, not only after an update. Turn it off with
  "Welcome window on start" in the General settings.
- **Knave 1e rules, one switch each, in the Hacks settings:** a level every 1,000 XP; random ability raises by
  1e's d20 against defense (Level Up's Random button and random creation above level 1); and group initiative,
  one d6 at the start of each round (1–3 the enemies act first, 4–6 the PCs), rolled by the Game Master. The
  "Max HP at each new level" setting gains 1e's one d8 per level, and first-level HP gains 1d8.
- **More of Knave 1e, which is CC BY 4.0.** Reaction, Alignment (a new trait), the starting-gear tables and the
  100 level-less spells ship filled. A table you build from your 2e book replaces its 1e counterpart by name.
  Random spellbooks draw from your own Spells table once it has rows, otherwise from 1e's; the new "Spell list"
  setting can switch back to 1e. A new hack, "Knave 1e starting gear", rolls 1e's armor, helmet and shield and
  four items at creation (1e armor at AC 12/13/14 becomes 1/2/3 armor points).
- **Traits that fill.** The ten character traits (Physique to Misfortune) were Knave 1st-edition tables that
  Knave 2e's book does not have, so they always came out blank. Their tables now ship filled from Knave's first
  edition, which is CC BY 4.0 (credited in each table, LICENSE.txt, the README and the welcome window). Two
  Knave 2e traits, Personality and Mannerism, come first and fill from your rulebook PDF.
- Create Character is two big buttons: Randomly Generated and Blank Sheet, each with one line.
- The name d20 on the sheet joins a surname's two halves ("Adder-" + "bald") instead of leaving a trailing hyphen.
- The portrait picker rolls a random portrait in Char Gen Mode.
- The Inventory tab says how many coins the character has.
- **Bigger text, and your own text size.** Base Knavery's windows default to Large, and each player picks
  Normal, Large, Larger or Largest under Configure Settings → Base Knavery. Sheets and the dashboard open
  larger to match. Chat cards keep their size.
- The sheet footer is one short line; the welcome window keeps the full disclaimer and credits.
- The equip toggle is a fist.
- Traits open expanded, a Blank character starts with its traits rolled, and Char Gen Mode adds Roll every trait.
- Careers change only at level 1, in Char Gen Mode (the GM can always): each career card
  rerolls or picks a replacement, which takes back the old career's items and gives the new one's. Removing a
  career takes back its items too. A career's items now sit on their own rows.
- The settings windows' labels no longer wrap with gaps.
- **Char Gen Mode** (was Character Creation Mode). Players edit ability scores only with it on, and level and XP
  only when the GM's new switch "Players may change level & XP" is on too (dashboard, settings and a macro).
- An up arrow in the character's title bar when Char Gen Mode is on and the XP is there: it opens Level Up.
- Random creation asks where the 3 ability points go (or lets 3d6 decide), then rolls the rest. A character
  gets one spellbook per point of INT it starts with; a level-3 character no longer gets books for INT gained
  by its levels.
- The dashboard's XP tab: the same amount to each character, a different amount to each, or a total split evenly.
- New settings for max HP at each level (Knave 2e's reroll, add 1d6, or reroll keeping the better) and for
  first-level HP (1d6 or 1d4 + 2). The Growth page says what the next level brings.
- The Game Master's notes on the Growth page: the GM writes them, the player reads them.
- The ability roll link has a large d20 beside the name; both light up and show the tooltip. The AC tooltip
  states the rule: AC = 11 plus 1 per piece of equipped armor.
- The taglines under the abilities now list what each is used for, e.g. Strength: melee attacks,
  lifting, climbing, breaking free.
- The GLOG grimoire hack is gone. In a world that used it, a Grimoire is now an ordinary item
  and its spellbooks return to the inventory, taking slots and casting the Knave way.
- The actor sheet laid out after the Knave 2e sheet: the pages on a thumb-tab rail off the
  window's edge (DB Mythic's); the Knave page with the portrait, name, careers, level and coins
  over six circled abilities, AC in a shield, HP and wounds as bars, Rest, Heal Wound, the Die
  of Fate and the attacks; then Inventory (with a slots strip), Growth (the level ladder and
  careers) and Description (traits, biography, notes). The NPC sheet follows the same frame.
- The saves strip (Paralysis, Breath & Blast…) left the sheet; the GM dashboard, the print
  sheet and `game.knavery.rollSave` still roll them.
- The footer credits Knave: Second Edition to Ben Milton and Questing Beast LLC beside the
  Made for Knave logo, which swaps to its white version on the dark theme.
- The guide pack ships its page HTML trimmed, as Foundry stores it, so opening a world no
  longer rewrites the pack.
- **Your rulebook inside Foundry.** **Choose from this computer** (welcome window, dashboard,
  Configure Rulebook) uploads your own copy of the Knave 2e PDF to the server's
  `knavery-rulebook` folder and opens it; a PDF already on the server can be picked instead.
  Only its path is stored.
  It opens in Foundry's pdf.js viewer; **B** toggles it; the dashboard's tables carry a book icon
  at their page, and the table importer offers the page too; the GM can show a page to players
  when they are allowed to read it. A page-offset setting serves other printings.
- **Tables from your rulebook.** Build tables from the book (dashboard, Configure Rulebook, and
  right after you choose your PDF) reads every table in your copy of Knave 2e in your browser:
  careers, spells, names (male and female, 1d200), surnames (now joined from the book's two
  halves), reaction, and some seventy more, from weather to weaknesses. A review shows each
  table's rows to correct or untick; then they become world roll tables in a "From your
  rulebook" folder, and the system rolls on them at once. A rebuild replaces only tables it
  built that you have not changed; anything you made, imported or edited is kept. Spellbooks
  rolled at creation carry the spell's effect.
- **A welcome window** for the GM after each update: the system, its author, that it is
  unofficial, the Knave 2e credit, the Made for Knave logo and where to buy the book. The
  Settings sidebar gains Welcome & credits, Rulebook and (for the GM) Dashboard buttons.
- The Configure submenus render again: their template had never been committed. Path settings
  (the portrait folder, the rulebook) get core's file picker.
- The README shows the yellow Made for Knave logo at a modest size.
- **Fixes from the first Foundry review:**
  - Sheets you can only look at (a bestiary creature in its compendium, another player's
    character) keep their page tabs, the Die of Fate and the NPC Check working.
  - A career's Active Effects (say +2 max HP) no longer add up on every edit: the sheet's
    boxes hold the stored value, and a dashed outline and tooltip show the value in play.
    Level-up works from the stored values too.
  - Pressing Enter in the roll prompt rolls Normal, not Disadvantage; in the level-up
    dialog it levels up with the ticked abilities, not at random.
  - Only the roller and the GM get a damage card's Apply buttons. The GM applies a relayed
    request only from that card's author, for its total, to targets they can see. An
    applied card says so, and asks before applying again. Damage to a hidden token is
    reported to the GM only.
  - An item offer whose card names someone else's item can no longer be accepted.
  - Item descriptions, biographies, notes and career texts can no longer carry working
    sheet buttons or form fields.
  - Rolls from sheets follow the chat's roll mode; the dashboard's private rolls use
    Foundry's new message modes.
  - Duplicating or importing an actor keeps its token settings. New hirelings and
    companions start friendly, other NPCs neutral, monsters hostile.
  - The marketplace loads its stock in one request per compendium, takes the coins before
    handing over the item, rounds a fractional price up, allows one purchase at a time, and
    offers the free Take only when the player may use the creation tools. Aisle rows are
    renumbered after an add or a remove.
  - A rulebook-built table you have linked to items, re-imaged or given a new formula
    counts as yours, and a rebuild keeps it.
  - The table importer writes the new rows before removing the old ones, and turns a link
    that names nothing into a plain text row instead of failing.
  - A player's Create Character is always answered: refused, failed or made, and only once.
  - B closes the rulebook while you are reading in it, and the reader keeps its page when
    popped out or when settings are saved.
  - A limited viewer sees no page rail. Pick-lists ignore Enter with nothing chosen.
    "1 wound" and "1 spellbook" read right. A weapon with no dice for damage still attacks.
    A monster casts at its level.
  - The disclaimer reads the same everywhere. The rulebook settings say plainly what
    "Players may read it" does and does not do.
  - Releases are headed "Base Knavery", and a refused release can be retried.

## 0.1.0

First release: a Knave 2e-compatible system on ApplicationV2 for Foundry v14.

- Character sheet in the Air Bladder layout:
  - pronouns beside the name; careers, level and XP; HP, AC, wounds and coins
  - Rest, Heal Wound and the Die of Fate; six abilities with their defenses
  - value highlighting and status banners; Print
- Edge prompt on every check, save and attack (Disadvantage, Normal, Advantage):
  - two paradigms: Knave 2e's ±5, or 2d20 keep-high/low
  - "Roll damage at the same time", ticked by default
- Attacks roll against each target's AC, with free maneuvers at 21+, weapon breaks on a natural 1, and power attacks.
- Damage fills wound slots from the top once HP is gone; direct damage; monsters die at 0 HP.
- Inventory:
  - 10 + CON slots; equipping armor sets AC; equipped weapons become attacks
  - give and receive items between players
- Marketplace with aisles, and the GM's Marketplace Manager for aisles, stock, price overrides and hiding.
- Character creation, random or from a blank sheet, at a level within the GM's range.
- Character Creation Mode with dice and pick-lists, and Level Up.
- Careers as custom backgrounds: sheet features, starting items and Active Effects.
- Portrait gallery and picker; the change log of hand edits.
- The Game Master's Dashboard:
  - roll requests with a reason, and their results
  - damage, hazard dice, reaction, encounter distance and morale
  - tables, and the player-tool switches
- Table importer: every shipped table is an empty shell for the GM to fill.
- GM macros; a statistics-only bestiary and hirelings; gear with prices.
- The GLOG grimoire hack; hard-mode wounds; an in-world guide.
