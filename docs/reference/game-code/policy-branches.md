# How unmodified BNW game code reads PolicyBranchTypes and PolicyBranch_Disables

## Source used (read this first)

- The game code Firaxis released, as it was in June 2014 ([README.md](README.md) says more). The installed game is newer.
- `BASE/` stands for its folder `CvGameCoreDLL_Expansion2/`. Line numbers are of that version. `CvWeightedVector.h` is in `CvGameCoreDLLUtil/include/` of the same code.
- Base rows: `docs/reference/civ5db/` (`PolicyBranchTypes.csv`, `PolicyBranch_Disables.csv`, `Policies.csv`, `Policy_Disables.csv`, `Buildings.csv`, `Eras.csv`, `Defines.csv`, `PostDefines.csv`).
- **Scope:** DLL only. The social policy screen (`SocialPolicyPopup.lua`/`.xml`), the ideology choice screen, the Civilopedia, the leader title and every tooltip are Lua/XML UI or exe and are **not in this source**. Where an answer lies there it says **not in the game code read**. "Read" = traced in the code; nothing here was run in a game.

## The base rows (BNW, all DLC)

| ID | Type | EraPrereq | FreePolicy (opener) | FreeFinishingPolicy | 1st/2nd adopter | PurchaseByLevel | LockedWithoutReligion | AI flags |
|---|---|---|---|---|---|---|---|---|
| 0 | POLICY_BRANCH_TRADITION | — | POLICY_TRADITION | POLICY_TRADITION_FINISHER | 0/0 | 0 | 0 | — |
| 1 | POLICY_BRANCH_LIBERTY | — | POLICY_LIBERTY | POLICY_LIBERTY_FINISHER | 0/0 | 0 | 0 | — |
| 2 | POLICY_BRANCH_HONOR | — | POLICY_HONOR | POLICY_HONOR_FINISHER | 0/0 | 0 | 0 | — |
| 3 | POLICY_BRANCH_PIETY | — | POLICY_PIETY | POLICY_PIETY_FINISHER | 0/0 | 0 | **1** | AIDelayNoReligion |
| 4 | POLICY_BRANCH_PATRONAGE | ERA_CLASSICAL | POLICY_PATRONAGE | POLICY_PATRONAGE_FINISHER | 0/0 | 0 | 0 | AIDelayNoCityStates |
| 5 | POLICY_BRANCH_AESTHETICS | ERA_CLASSICAL | POLICY_AESTHETICS | POLICY_AESTHETICS_FINISHER | 0/0 | 0 | 0 | — |
| 6 | POLICY_BRANCH_COMMERCE | ERA_MEDIEVAL | POLICY_COMMERCE | POLICY_COMMERCE_FINISHER | 0/0 | 0 | 0 | — |
| 7 | POLICY_BRANCH_EXPLORATION | ERA_MEDIEVAL | POLICY_EXPLORATION | POLICY_EXPLORATION_FINISHER | 0/0 | 0 | 0 | — |
| 8 | POLICY_BRANCH_RATIONALISM | ERA_RENAISSANCE | POLICY_RATIONALISM | POLICY_RATIONALISM_FINISHER | 0/0 | 0 | 0 | AIDelayNoScience |
| 9 | POLICY_BRANCH_FREEDOM | ERA_INDUSTRIAL | — | — | **2/1** | **1** | 0 | AIDelayNoScience |
| 10 | POLICY_BRANCH_ORDER | ERA_INDUSTRIAL | — | — | 2/1 | 1 | 0 | AIDelayNoScience |
| 11 | POLICY_BRANCH_AUTOCRACY | ERA_INDUSTRIAL | — | — | 2/1 | 1 | 0 | AIDelayNoScience |

- `Civilopedia` and `Strategy` are empty on every row; `Help` = `TXT_KEY_POLICY_BRANCH_<X>_HELP`, `Title` = `TXT_KEY_<X>_TITLE`. **`AIMutuallyExclusive` is 0 on every row**, `AIDelayNoCulture` 0 on every row.
- **`PolicyBranch_Disables` is empty** (header only). So is `Policy_Disables`.
- `Policies.csv` (111 rows): the 9 openers and 9 finishers have **no** `PolicyBranchType` (empty) and `Level` 0. The 9 ordinary branches have 5 policies each (`Level` 0). Each ideology has 16 tenets: 7 at `Level` 1, 6 at `Level` 2, 3 at `Level` 3, no opener, no finisher.
- Other tables that name a branch: `Buildings.PolicyBranchType` (12 wonders, one per branch, e.g. `BUILDING_KREMLIN` → Order, `BUILDING_STATUE_OF_LIBERTY` → Freedom, `BUILDING_PRORA_RESORT` → Autocracy); `Policies.PolicyBranchType`; `PostDefines` rows `POLICY_BRANCH_FREEDOM/AUTOCRACY/ORDER` (→ `Defines` 9/11/10). `Buildings.XBuiltTriggersIdeologyChoice` = 3 on `BUILDING_FACTORY` only.

---

# Part 0. What a branch is and what the game does with it

## Loading
- `PrefetchCollection(GC.getPolicyBranchInfo(), "PolicyBranchTypes")` (`CvDllDatabaseUtility.cpp` 313; rows `ORDER BY ID`, a gap in IDs leaves a NULL entry), right after Policies (312). `CvPolicyBranchEntry::CacheResults` (`CvPolicyClasses.cpp` 1765-1819). Types of every table are registered before any table is cached, so a branch may name policies and eras by type.
- **No fixed count anywhere in the DLL.** Every per-branch array is sized from the table (`CvPlayerPolicies::Init`, 1998-2038: unlocked, blocked, finished, chosen). Branch loops run to `GetNumPolicyBranches()` / `GC.getNumPolicyBranchInfos()`. The policy AI puts branches and policies in one weighted list, branches first, offset by the table's branch count (`CvPolicyAI.cpp` 177, 244; `CvPolicyClasses.cpp` 4004-4011). Its reserve `SAFE_ESTIMATE_NUM_POLICIES 64` (`CvPolicyAI.h` 16) is only a starting size (base already has 111 policies).
- Saves store branch state by **type hash** (`CvPlayerPolicies::Read/Write`, 2129-2216), so adding a branch does not misread the per-player branch flags. (The legacy `ms_V0PolicyBranchTags` list of 10 names in `CvInfosSerializationHelper.cpp` 123-135 is only for very old saves.) The usual rule still holds: mods are fixed per save.

## Opening an ordinary branch (`PurchaseByLevel` = 0)
1. **Can it be opened?** `CvPlayerPolicies::CanUnlockPolicyBranch` (3056-3115): enough culture for the next policy cost or a free policy in hand; **not `PurchaseByLevel`** (3069); not `LockedWithoutReligion` in a no-religion game (3074-3080); the **team's** current era ≥ `EraPrereq` (3082-3091); then the Lua test `PlayerCanAdoptPolicyBranch` (3104) may veto. **It does not look at `PolicyBranch_Disables`/blocking** (see Part 2).
2. **Open it.** `DoUnlockPolicyBranch` (2993-3053), called by the AI (`DoPolicyAI` 4004-4008) or by the human's net message `ResponseUpdatePolicies` (`CvDllNetMessageHandler.cpp` 950-990):
   - `SetPolicyBranchUnlocked(…, true)` (3126-3195): adds first/second adopter free policies (B11, B12) as ordinary free policies (3189).
   - `DoSwitchToPolicyBranch` (3214-3324): the Disables logic (Part 2).
   - grants `FreePolicy` (the opener) with `setHasPolicy` (3013-3018).
   - **pays**: one free policy if any is in hand, else the full next policy cost in culture (3020-3028). Note the order: free policies from B11 are given **before** the payment, so the first one pays for the opening itself.
   - recomputes the next cost, fires Lua hook `PlayerAdoptPolicyBranch` (3051).
3. **Opening counts like a policy for the cost**, but only through the opener: the opener is an owned policy, and `GetNextPolicyCost` counts owned policies (below). A branch with no opener costs culture to open and does not raise later costs.

## Adopting a policy in a branch
- `CvPlayerPolicies::CanAdoptPolicy` (2829-2990): not owned; culture (or a free policy, or a free tenet if `Level` > 0); **the policy must have a `PolicyBranchType`** (a policy without one is "a freebie that comes with the branch" and can never be picked, 2862-2867); the branch is unlocked; for a `PurchaseByLevel` branch, a policy of `Level` L > 1 needs **more** owned tenets of level L-1 than of level L after taking it (2881-2894); `Policy_PrereqORPolicies`, `Policy_PrereqPolicies`, `Policy_Disables`, `TechPrereq`, Lua `PlayerCanAdoptPolicy`. **No check that the branch is blocked.**
- `CvPlayer::doAdoptPolicy` (`CvPlayer.cpp` 11991-12049): pays (free tenet for a tenet, else free policy, else culture), `setHasPolicy`, calls `SetPolicyBranchUnlocked` on the policy's branch (no effect, it is already open).

## Finishing a branch
- In `CvPlayerPolicies::SetPolicy` (2238-2318): after any policy **with a branch** is gained, the branch is finished when the player owns **every policy whose `PolicyBranchType` is that branch** (2270-2302). Openers and finishers have no branch, so they are not part of the test.
- If finished and `FreeFinishingPolicy` is set: `setHasPolicy(finisher)` and `ChangeNumFreePoliciesEver(+1)` (2304-2316), so the finisher **does not raise the next cost**.
- An ideology is "finished" too once all 16 of its tenets are owned (no finisher). Losing a policy clears the flag.
- Who reads "finished": `Projects.CultureBranchesRequired` (`CvPlayer.cpp` 7295, see `projects.md`); faith purchase of Great People (below); Reformation belief AI scoring; the exe through `CvDllPlayer::GetNumPolicyBranchesFinished` (`CvDllPlayer.cpp` 341, use **not in the game code read**); Lua; achievements by **branch ID 0-8** (`SetPolicyBranchFinished`, 3454-3511, switch on `case 0 … case 8`).

## Culture cost of the next policy — `GetNextPolicyCost` (2771-2826)
`n` = policies owned − (free policies ever − free policies unspent − free tenets unspent). Cost = `(n × POLICY_COST_INCREASE_TO_BE_EXPONENTED 3) ^ POLICY_COST_EXPONENT 2.01 + BASE_POLICY_COST 25`, then × (1 + (cities − 1) × world `NumCitiesPolicyCostMod`% (reduced by policy discounts)), × player `PolicyCostModifier`, × game speed `CulturePercent`, × handicap `PolicyPercent`, rounded down to a multiple of `POLICY_COST_VISIBLE_DIVISOR` 5.
- **The number of branches plays no part.** The old "each branch after the first costs a buy" line is commented out (2777-2781). Adding a branch changes nobody's costs. Only the policies a player actually owns count.
- `NUM_POLICY_BRANCHES_ALLOWED` (2) + `Policies.NumExtraBranches` only bound the legacy "branches chosen" slots (3561-3605), read by nothing but Lua. In BNW they limit nothing in the DLL.
- The "you can adopt a policy" notification uses `GetNumPoliciesCanBeAdopted` (3608-3649; `CvPlayer.cpp` 4210), which counts the openers and branch policies of every branch the player has open **or could open now**. A branch the human cannot see would still keep this notification coming.

## Ideologies (`PurchaseByLevel` = 1) — how the game tells them apart
There are two mechanisms, and they do not agree:
1. **`PurchaseByLevel`** (generic, any row): cannot be opened by `CanUnlockPolicyBranch` (3068-3072); is opened only by a direct `SetPolicyBranchUnlocked` (AI `DoChooseIdeology`, human net message `ResponseIdeologyChoice` `CvDllNetMessageHandler.cpp` 768-772, scenario maps, Lua); gives **free tenets** instead of free policies and notifies every major civ "X has chosen Y" (3142-3184); tenet levels (CanAdoptPolicy); `GetLateGamePolicyTree` = **the first** `PurchaseByLevel` branch the player has open (3819-3840), which is what every "what ideology does X have" test calls: tourism modifier for different ideologies (`CvCultureClasses.cpp` 2833-2838, 4211-4212), diplomacy AI likes/dislikes (`CvDiplomacyAI.cpp` 14794, 14885, 21390, 21405), World Congress votes (`CvVotingClasses.cpp` 1407, 4007, 7946, 8035, 9284), the "choose ideology" notification; the **World Ideology resolution's choices are every `PurchaseByLevel` branch** (`CvVotingClasses.cpp` 2914-2925).
2. **Three hard-coded branches** through `PostDefines` `POLICY_BRANCH_FREEDOM`, `_AUTOCRACY`, `_ORDER` (looked up by `Type`, resolved to IDs at load, `CvDllDatabaseUtility.cpp` 201-230; read into `CvGlobals` 5583-5597, defaults 9/11/10, and **a value of 0 is treated as "missing"**):
   - `IsTimeToChooseIdeology` (3843-3891): returns false unless all three exist; then **era > `ERA_INDUSTRIAL` (looked up by name), i.e. the Modern era or later** or `XBuiltTriggersIdeologyChoice` buildings (3 Factories). **`EraPrereq` of the ideology rows plays no part here.**
   - AI `DoChooseIdeology` (`CvPolicyAI.cpp` 326-548): scores **only these three** and unlocks one. AI ideology switch (`DoConsiderIdeologySwitch`, 551-625) likewise.
   - Public opinion (`CvPlayerCulture::DoPublicOpinion`, `CvCultureClasses.cpp` 3110-3400; `ComputeHypotheticalPublicOpinionUnhappiness` 3409ff): pressure is counted for three ideologies; **another civ's ideology that is not Freedom or Autocracy counts as Order** (the `else` at 3220), and a current ideology that is not Freedom or Autocracy is handled as Order (3278). The preferred ideology for a revolution is always one of the three.
   - Shared-ideology trade route gold (`CvTradeClasses.cpp` 2120-2143): only if both have Freedom, both Order or both Autocracy.
   - Achievements (`CvGame.cpp` 6102ff, `CvPolicyAI.cpp` 616, `CvCultureClasses.cpp` 2275).
- **Ideology switch** (revolution), `DoSwitchIdeologies` (3392-3413): clears every policy of the old branch, re-locks it, unlocks the new one (free tenets again if it qualifies as first/second adopter, not counted as "free ever"), sets culture to 0, gives back (old tenets − `SWITCH_POLICY_BRANCHES_TENETS_LOST` 2) free tenets. Anarchy `SWITCH_POLICY_BRANCHES_ANARCHY_TURNS` 2 (`CvDllNetMessageHandler.cpp` 563, `CvPolicyAI.cpp` 613).
- **Ideology wonders** (Kremlin, Statue of Liberty, Prora): ordinary `Buildings.PolicyBranchType` — the city can build it only if the player has **unlocked** that branch (`CvPlayer::canConstruct`, `CvPlayer.cpp` 6998-7005). Generic; works for any branch, and does not care whether the branch is blocked.

## Other names hard-coded in the DLL (by `Type`, `getInfoTypeForString`)
- **Faith purchase of Great People** (Industrial era): Writer/Artist/Musician need **Aesthetics** finished, Scientist **Rationalism**, Merchant **Commerce**, Engineer **Tradition**, General **Honor**, Admiral **Exploration**, and the branch **not blocked** (`CvCity.cpp` 4562-4623), unless the religion has the "all Great People" belief. Liberty, Piety, Patronage and the ideologies give none. A new branch can never grant this.
- AI: `POLICY_BRANCH_PIETY` (economic strategy "started Piety", `CvEconomicAI.cpp` 4119); six branch names in Reformation belief scoring (`CvReligionClasses.cpp` 5556-5590); `AIGRANDSTRATEGY_*` and `FLAVOR_*` names for level 3 tenets (`CvPolicyAI.cpp` 251-285).
- `ERA_INDUSTRIAL` (ideology timing: the test is *after* it, so the Modern era, `CvPolicyClasses.cpp` 3855; `CvPlayer.cpp` 4233).

---

# Part 1. PolicyBranchTypes columns

### B1. ID
1. **Read:** `CvBaseInfo::CacheResults` (`CvInfos.cpp` 47-76); rows ordered by ID.
2. **Effect:** index into every per-branch array; the AI's choice list (`< branch count` = a branch).
3. **Hard-coded IDs:** achievements by ID 0-8 (`CvPolicyClasses.cpp` 3469-3500); `CvGlobals` defaults Freedom 9, Autocracy 11, Order 10 (only used if the PostDefines rows are absent); **an ideology at ID 0 would be read as "no such ideology"** (`CvGlobals.cpp` 5584-5597).
4. **Traps:** a gap leaves a NULL entry; most loops check for NULL, but `ChooseNextPolicy` (`CvPolicyAI.cpp` 172) dereferences `GetPolicyBranchEntry(branch)` unchecked. **Let the database assign the ID.** Never renumber base rows.

### B2. Type
1. **Read:** type map.
2. **Effect:** named by `Policies.PolicyBranchType`, `Buildings.PolicyBranchType`, `PolicyBranch_Disables`, `PostDefines`.
3. **Hard-coded names:** `POLICY_BRANCH_FREEDOM/ORDER/AUTOCRACY` via PostDefines; `PIETY`, `TRADITION`, `HONOR`, `AESTHETICS`, `COMMERCE`, `EXPLORATION`, `RATIONALISM` by name (Part 0).
4. **Traps:** renaming or deleting a base type silently breaks Great Person faith purchase, AI strategies, and (for the three ideologies) **switches off ideology choice, public opinion and the AI ideology choice for everyone** (`IsTimeToChooseIdeology` returns false when any of the three is missing). If the PostDefines lookup fails the `Defines` row is simply not replaced (`CvDllDatabaseUtility.cpp` 216-230). **Never rename or delete base types**; new rows get a new unique `POLICY_BRANCH_…`.

### B3. Description
1. **Read:** `CvBaseInfo` (text key).
2. **Effect:** the ideology-chosen / ideology-changed notifications (`CvPolicyClasses.cpp` 3155-3165), World Congress ideology choices and effect summary (`CvVotingClasses.cpp` 91-97, 4815-4821), public-opinion tooltip (`CvCultureClasses.cpp` 3386), Lua opinion strings (`Lua/CvLuaPlayer.cpp` 9793-9806). The policy screen's use is not in the game code read.
3. **Trap:** a missing Language row shows the raw key.

### B4-B6. Civilopedia, Strategy, Help
Read by `CvBaseInfo`, **never used by the DLL**. UI only (not in the game code read). Base: Civilopedia/Strategy empty, Help set.

### B7. Title
**Not read by the DLL at all** (no `"Title"` in the source). The DLL exposes `GetDominantPolicyBranchForTitle` (the branch the player picked most recently three times in a row, else the branch with most policies, openers counted, `CvPolicyClasses.cpp` 3703-3778) to Lua; the leader title shown from it is **not in the game code read**.

### B8. EraPrereq
1. **Read:** `GetEraPrereq`, two readers only:
   - `CanUnlockPolicyBranch` (3082-3091): the **team's** current era must be ≥ it. Empty = no era limit.
   - `PolicyHelpers::GetNumFreePolicies` (4105-4127): first/second adopter free policies are given **only if `EraPrereq` ≥ the game's start era**.
2. **Effect on ideologies:** none on *when* they can be chosen (that is hard-coded, Part 0); only on whether free tenets are given (a game started in the Modern era gives none; one started in the Industrial era still does).
3. **Kind:** an `Eras` type.
4. **Traps:** misspelled = no limit and no adopter bonus (silently). An **empty** EraPrereq means `NO_ERA` (-1), which is below every start era, so **a branch with no era never gives first/second adopter free policies**. Raising Tradition/Liberty/Honor/Piety above Ancient leaves players with nothing to open at the start (the opener only comes with a branch).
5. **Safe:** changing the era of an ordinary base branch (e.g. Piety to Classical) — plain, read in one place.

### B9. FreePolicy (the opener)
1. **Read:** granted in `DoUnlockPolicyBranch` (3013-3018); used to map branch-less policies to their branch for blocking (`Reset`, 2090-2124), for history/title (3660-3677, 3740-3754), for the "can adopt" count (3612-3627), scenario maps (`CvWorldBuilderMapLoader.cpp` 465-492); AI branch weight adds the opener's weight (`CvPolicyAI.cpp` 805).
2. **Effect:** the opener's own `Policies` row is the "opening bonus" (e.g. `POLICY_TRADITION`). It counts as an owned policy, so it raises the next policy cost exactly like an adopted policy.
3. **Kind:** a `Policies` type, meant to have **no `PolicyBranchType`** (all base openers are branch-less, `Level` 0).
4. **Traps:**
   - **Empty on an ordinary branch:** opening costs culture and gives nothing; and the AI's `WeighBranch` then reads `m_PolicyAIWeights.GetWeight(-1)` (`CvPolicyAI.cpp` 805; `CvWeightedVector::GetWeight` only `assert`s the index, `CvWeightedVector.h` 69-75): **an out-of-bounds read** in the release DLL, a garbage branch weight at best (read, not tested). Base ideologies have no opener but never reach this code (they cannot be opened by `CanUnlockPolicyBranch`). **Every new ordinary branch needs an opener.**
   - **An opener that has a `PolicyBranchType`:** if it is in another branch it is owned without that branch being open, counts towards finishing *that* branch, and is blocked/unblocked with *that* branch; if it is in its own branch it becomes one of the policies to finish. Neither is what the form means. Require a branch-less policy.
   - **Two branches sharing one opener:** the second gives nothing (already owned) and blocking maps the opener to the lower-ID branch only.
   - **The opener of another branch, or a finisher:** same as above; refuse.
   - A branch-less policy that is nobody's opener or finisher can never be had (CanAdoptPolicy refuses branch-less policies).

### B10. FreeFinishingPolicy (the finisher)
1. **Read:** `SetPolicy` (2304-2316); AI adds the finisher's weight to the policy that would finish the branch (`CvPolicyAI.cpp` 166-176); blocking switches its effects off and on (3349-3352).
2. **Effect:** given when every policy of the branch is owned; counted as a free policy (no cost increase). Base: every ordinary branch has one; ideologies none.
3. **Traps:**
   - **A finisher whose `PolicyBranchType` is its own branch:** the branch can only be "finished" once the finisher is owned, which only happens when the branch is finished — so it is never given automatically; a player who buys it by hand then also gets +1 "free policy ever" for a policy they paid for (cheaper future policies). Require a branch-less policy.
   - Empty: finishing still counts (projects, Great Person faith purchase by name), just no bonus. Safe.
   - Blocking quirk: when a branch is blocked (Part 2) the finisher is processed off (`SetPolicyBranchBlocked` 3349-3359) but `IsPolicyBlocked` does not map finishers to their branch (`Reset` only maps openers, 2105-2120), so its modifier-style effects (`GetNumericModifier` and friends, 2393ff) keep counting. Dormant in base (no Disables).
   - A branch with **no policies at all** is never "finished" (the test runs only when a policy of that branch is gained).

### B11. FirstAdopterFreePolicies / B12. SecondAdopterFreePolicies
1. **Read:** `PolicyHelpers::GetNumFreePolicies` (4105-4127): if `EraPrereq` ≥ start era, count **alive major civs that have the branch unlocked now** (4086-4103): 0 → first-adopter value, 1 → second-adopter value, else 0. Given in `SetPolicyBranchUnlocked` (3132-3189).
2. **Effect:**
   - Ideology (`PurchaseByLevel`): that many **free tenets** (`ChangeNumFreeTenets`, counted as free policies ever, so they do not raise the cost; on a revolution they are not counted as free, 3403). While a player has free tenets the AI must spend them on tenets (`CvPolicyAI.cpp` 152-158). The AI ideology score adds `IDEOLOGY_SCORE_PER_FREE_TENET` (36) per free tenet (`CvPolicyAI.cpp` 391-393). Base 2/1.
   - **Ordinary branch: also works** (`ChangeNumFreePolicies`). But they arrive just before the opening is paid for, so **the first free policy pays for opening the branch itself** (`DoUnlockPolicyBranch` 3008, 3020-3028). FirstAdopter = 1 on an ordinary branch means "the first civ opens it for free"; 2 means "opens it free and gets one more policy". Base ordinary rows are all 0.
3. **Traps:** needs a non-empty `EraPrereq` (B8) or nothing is ever given; "first" is counted among civs that have it **now**, so if the first adopter dies or (for ideologies) switches away, the next one gets the first-adopter bonus again; city-states never count. Values are not capped: large numbers are game-breaking.

### B13. PurchaseByLevel
1. **Read:** 6 places — `CanAdoptPolicy` level rule (2881-2894), `CanUnlockPolicyBranch` refuses (3069-3072), `SetPolicyBranchUnlocked` tenets + notification (3142-3184), `GetLateGamePolicyTree` (3831), World Ideology choices (`CvVotingClasses.cpp` 2920).
2. **Effect:** **this flag is what makes a branch an ideology** for every generic rule; the three hard-coded IDs do the rest (Part 0).
3. **Traps:** setting it on an ordinary branch makes it unopenable by the normal route (only the ideology screen / Lua / scenario could open it) and puts it in the World Ideology vote; clearing it on Freedom/Order/Autocracy makes them openable like ordinary branches at Industrial, with no opener, outside `GetLateGamePolicyTree` (so the player "has no ideology" for public opinion, tourism, diplomacy). 5CAM has no box for it.

### B14. LockedWithoutReligion
1. **Read:** only `CanUnlockPolicyBranch` (3074-3080): with the game option "no religion" the branch cannot be opened.
2. **Base:** Piety only. On an ideology row it would do nothing (ideologies skip that function).
3. **Safe** on ordinary branches; pair it with `AIDelayNoReligion` (redundant but harmless).

### B15. AIMutuallyExclusive
1. **Read:** only `CvPolicyAI::ChooseNextPolicy` (`CvPolicyAI.cpp` 188-221): if the AI has **any** flagged branch open, it will not consider opening **any other** flagged branch.
2. **Effect:** AI only. **It is one global group**, not pairs: every flagged branch excludes every other flagged branch. The human is not affected, and the rule `PolicyBranch_Disables` is not consulted.
3. **Base:** 0 everywhere (it was the AI side of the vanilla ideology exclusivity, now done by `PurchaseByLevel`).
4. **Use:** only together with symmetric `PolicyBranch_Disables` rows (Part 2), and only for one exclusive group per mod.

### B16-B19. AIDelayNoReligion, AIDelayNoCulture, AIDelayNoCityStates, AIDelayNoScience
1. **Read:** only `CvPolicyAI::IsBranchEffectiveInGame` (`CvPolicyAI.cpp` 812-835), called when the AI weighs **opening** a branch (228).
2. **Effect:** under the matching condition — game option no religion / **no policies** (`GAMEOPTION_NO_POLICIES`, not "no culture") / no science / **no city-state ever in the game** (`GetNumMinorCivsEver() <= 0`) — the branch's opening weight is 0. Weight 0 is never picked by the weighted top-choice roll (`ChooseFromTopChoices`, `CvWeightedVector.h` 222-260); it is chosen only when every option has weight 0 (random pick, `CvPolicyAI.cpp` 304-308). So "delay" = "open last".
3. **Base:** Piety NoReligion, Patronage NoCityStates, Rationalism and the three ideologies NoScience. **On ideology rows it is dead** (ideologies are never weighed this way). Human not affected.
4. **Safe:** any value; AI-only, mild.

---

# Part 2. PolicyBranch_Disables (PolicyBranchType, PolicyBranchDisable)

1. **Read:** `CacheResults` (1794-1816): `select PolicyBranchTypes.ID from PolicyBranch_Disables inner join PolicyBranchTypes on Type = PolicyBranchDisable where PolicyBranchType = ?`. A misspelled `PolicyBranchDisable` is **dropped silently** (inner join); a misspelled `PolicyBranchType` matches no branch, also silent.
2. **Effect** (`DoSwitchToPolicyBranch`, 3214-3324, run each time a branch is opened, and when the human clicks a blocked open branch, `CvDllNetMessageHandler.cpp` 973-983):
   - Opening A **blocks** every branch A disables, opened or not (3233-3246).
   - Blocking a branch runs `processPolicies(-1)` on every owned policy of it, its opener and its finisher (`SetPolicyBranchBlocked` 3327-3367), and `IsPolicyBlocked` hides them from the modifier getters (2393-2760; city code `CvCity.cpp` 461, 5942, 8634; city-state ally bonus `CvMinorCivAI.cpp` 5677). The player keeps the policies; they just stop working.
   - **Opening a blocked branch is allowed** (`CanUnlockPolicyBranch` does not look): it costs **anarchy** `SWITCH_POLICY_BRANCHES_ANARCHY_TURNS` = 2 turns (3222-3231; the code comment says 1, the Defines value is 2), unblocks it, blocks what it disables, then re-checks every other open blocked branch and unblocks those that no longer conflict (3252-3316). So Disables is a **"one at a time, switching costs anarchy"** rule, not "never both".
3. **Must be written both ways.** The unblock pass only re-blocks through the switched-to branch's own rows. With only "Tradition disables Liberty", opening Liberty later unblocks Liberty and leaves Tradition working too: both active. Write A→B and B→A. A row A→A is undone by the same pass (no effect).
4. **AI interaction (the main danger):** the AI's branch choice ignores blocking and Disables (`ChooseNextPolicy` uses `CanUnlockPolicyBranch` only), and `CanAdoptPolicy` does not refuse policies of a blocked branch. Without `AIMutuallyExclusive` on the same branches the AI will open the disabled branch (anarchy, loses the other branch's effects) and the AI never switches back (only the human net message calls the switch).
5. **Latent bug (read, not tested):** a policy adopted while its branch is blocked is processed on (`setHasPolicy` → `processPolicies(+1)`, `CvPlayer.cpp` 11960-11969) although the branch is blocked, and when the branch is later unblocked it is processed on **again** (3354-3358): its one-shot and counter effects apply twice. The AI can reach this (point 4); whether the human screen lets one click a policy of a blocked branch is not in the game code read.
6. **Base:** empty (BNW does not use it; ideologies are exclusive through `PurchaseByLevel` + `GetLateGamePolicyTree` instead).
7. **Use:** one symmetric group of ordinary branches, with `AIMutuallyExclusive` = 1 on every member, though the AI may still buy policies of a branch it cannot use. Not for ideologies (already exclusive). Not for more than one group (the AI flag cannot express two groups).

---

# Part 3. Can a mod add a new branch?

## What the DLL does with a new **ordinary** branch (PurchaseByLevel 0)
- **Loads and plays correctly** if it has an opener (branch-less policy), policies with `PolicyBranchType` = the new branch, optionally a finisher and an era. Arrays are sized from the table; saves use type hashes; cost does not depend on branch count.
- **The AI can take it:** `ChooseNextPolicy` loops over every branch (209-245): openable (`CanUnlockPolicyBranch`), not yet open, weight = sum of AI weights of its policies with no `Policy_PrereqPolicies` row + the opener's weight (`WeighBranch` 775-810), × 22% (`POLICY_WEIGHT_PERCENT_DROP_NEW_BRANCH` 78), ÷ 3 under the culture grand strategy. Policy weights come only from `Policy_Flavors` (`AddFlavorWeights` 103-135, propagated to prerequisites). **With no `Policy_Flavors` on its policies the branch weighs 0** and the AI opens it only when nothing else is left. Without an opener the AI weighing reads out of bounds (B9).
- **Game systems treat it as a plain branch**: counts for `CultureBranchesRequired`, can carry a wonder through `Buildings.PolicyBranchType`, can be locked by religion or era. It **cannot** unlock faith-purchased Great People (hard-coded names) and gets no achievement (IDs 0-8).

## Can the human see and open it?
- The human opens a branch only through the policy screen, which sends `ResponseUpdatePolicies` with the branch ID. That screen is `SocialPolicyPopup.lua`/`.xml` in the game's UI files, **not in the game code read**. The DLL places no limit, but the screen has a fixed button and panel for each of the game's branches ("Part 2: the policy screen", below), so a new one has no place on it. Policy positions (`GridX`/`GridY`) are not read by the DLL either.
- So **a new ordinary branch is real for the AI and the rules, but not for the human**, who cannot see or open it. 5CAM therefore offers none.
- A table-only mod cannot add a UI. The **base** branches can be changed (Part 4), and policies added **into** them (the screen shows those when they have a free grid slot).

## A new **ideology** (PurchaseByLevel 1): not viable
- The AI never picks it (`DoChooseIdeology` scores only the three PostDefines branches) and never switches to it.
- The human could pick it only if the ideology screen (Lua, not in the game code read) lists it; the net message `ResponseIdeologyChoice` would accept **any** branch ID without checking (`CvDllNetMessageHandler.cpp` 768-772).
- Public opinion would count it as Order (Part 0), the revolution target is always one of the three, the shared-ideology trade bonus ignores it, but the World Congress **does** offer it as a World Ideology, and tourism/diplomacy treat it as "a different ideology".
- If a player ever has two `PurchaseByLevel` branches open, `GetLateGamePolicyTree` sees only the lower ID.
- So 5CAM offers no new ideology. New tenets go inside the three base ideologies (policies table, `Level` 1-3).

---

# Part 4. Changing the game's own branch rows

| Change | Verdict | Why |
|---|---|---|
| `EraPrereq` of an ordinary branch (e.g. Patronage to Ancient, Rationalism to Medieval) | **Safe** | Read in one place; warn if Tradition/Liberty/Honor/Piety all go above Ancient (nothing to open early). Clearing it also kills first/second adopter bonuses (B8). |
| `EraPrereq` of an ideology | **Misleading** | Does not change when ideologies are chosen (hard-coded: the Modern era, i.e. after `ERA_INDUSTRIAL`, or 3 Factories); only whether free tenets are given. |
| `FirstAdopter/SecondAdopterFreePolicies` of an ideology | **Safe**, small numbers | Free tenets; AI reads them. |
| Same on an ordinary branch | **Safe with explanation** | First free policy pays for the opening; needs an `EraPrereq` (B11). |
| `FreeFinishingPolicy`: point to another branch-less policy, or a new one | **Safe** if branch-less and not anyone's opener | The finisher's own row is the bonus. |
| `FreePolicy`: point to another branch-less policy | Safe only if branch-less, unique to this branch | B9 traps. Changing the opener row's columns (Policies table) is the simpler way. |
| Remove an opener (empty `FreePolicy`) | **Dangerous** | Out-of-bounds AI read; opening gives nothing. |
| Remove a finisher (empty) | Safe | Finishing still counts. |
| `LockedWithoutReligion` / `AIDelay*` | Safe | Narrow, plain effects. |
| `PolicyBranch_Disables` between ordinary branches | **Advanced** | Symmetric rows + `AIMutuallyExclusive` on all members; anarchy on switch; latent double-effect bug. |
| `AIMutuallyExclusive` alone | Pointless/harmful | AI-only; without Disables it just stops the AI from mixing branches the human may mix. |
| `PurchaseByLevel` | **Never** | Turns ordinary ↔ ideology (B13). |
| `Type`, `ID` | **Never** | Hard-coded names, PostDefines, IDs. |
| Delete a base branch | **Never** | Same; deleting an ideology turns off the whole ideology system. |
| `Description`/`Help` text | Safe | Text only. |

---

## Summary table

| Column | Read by vanilla DLL | Effect in play | Main trap |
|---|---|---|---|
| ID | yes | index; achievements 0-8; ideology ID 0 = "missing" | let DB assign; never renumber |
| Type | yes | named by Policies, Buildings, Disables, PostDefines | 10 base names hard-coded; renaming an ideology kills the ideology system |
| Description | yes (text) | ideology notifications, World Congress, public opinion text | missing Language row shows key |
| Civilopedia / Strategy / Help | read, unused | UI only | — |
| **Title** | **no** | UI (leader title) — not in the game code read | — |
| EraPrereq | yes | team era to open; gate for adopter bonuses | empty = no adopter bonus; on ideologies does not set timing |
| FreePolicy | yes | opener granted on opening; raises next cost | empty on ordinary branch → AI out-of-bounds read; must be branch-less |
| FreeFinishingPolicy | yes | given when all branch policies owned; free | must be branch-less; still counts while blocked (quirk) |
| FirstAdopterFreePolicies | yes | free tenets (ideology) / free policies (ordinary) | first one pays the opening on ordinary branches; needs EraPrereq |
| SecondAdopterFreePolicies | yes | same for the second civ | same |
| **PurchaseByLevel** | yes | **= ideology** (tenet levels, cannot be opened normally, World Congress) | turns an ordinary branch into an ideology or back |
| LockedWithoutReligion | yes | cannot open in no-religion games | no effect on ideologies |
| AIMutuallyExclusive | yes (AI) | one global group: AI opens at most one | not pairs; human unaffected |
| AIDelayNoReligion/Culture/CityStates/Science | yes (AI) | opening weight 0 under the option | "NoCulture" = no-policies option; dead on ideologies |
| PolicyBranch_Disables | yes | opening A blocks B; switching costs 2 turns anarchy | must be symmetric; AI ignores it; latent double effect |

---

## Easy to miss
- The branch count does not affect policy cost at all; only owned policies do.
- Ideology **timing** ignores `EraPrereq`: it is an era after `ERA_INDUSTRIAL` (the Modern era) or 3 Factories.
- An ideology at ID 0 is treated as absent; deleting or renaming one of the three base ideologies turns off ideologies for the whole game.
- Public opinion lumps every ideology that is not Freedom or Autocracy into Order.
- First-adopter free policies also work on ordinary branches, but the first one is spent on the opening.
- `PolicyBranch_Disables` lets you open a disabled branch (with 2 turns of anarchy) and switches back and forth; the AI ignores it.
- `Title` is not read by the DLL.
- Faith purchase of each Great Person type is tied to finishing one named base branch.

## Part 2: the policy screen

Read from the Steam install, `Assets/DLC/Expansion2/UI/InGame/Popups/SocialPolicyPopup.lua` and
`SocialPolicyPopup.xml` (Brave New World's own copy; the game's files, not quoted at length here).

1. The screen layout has exactly nine branch buttons, `BranchButton0` to `BranchButton8`.
2. `Init()` and the update loop walk `GameInfo.PolicyBranchTypes[i]` from ID 0 upwards and stop at the
   first missing ID or the first branch with `PurchaseByLevel` (an ideology). Each branch with ID `i`
   uses button `BranchButton<i>`: a branch's place on screen is its ID.
3. Policies are drawn on a panel chosen by their branch's Type name, one `if` per base branch
   (`POLICY_BRANCH_LIBERTY` … `POLICY_BRANCH_RATIONALISM`, the same in `GetPipe`). A policy of any other
   branch gets no panel and is not drawn.
4. The ideology screen picks its art by the three ideology names (`POLICY_BRANCH_AUTOCRACY`, `_FREEDOM`,
   `_ORDER`).

**Conclusion:** a new branch added by a mod gets ID 12 or above (after the three ideologies), so the
loop never reaches it, it has no button, and its policies have no panel. With the game's own screen a
human player can never see or open it; only a replacement screen (a script, outside 5CAM) could show
one. A new ideology likewise has no art and, per Part 1, no game code. So `PolicyBranchTypes` is
"changeable but not creatable" in 5CAM: the twelve rows the game ships can be changed, none added.

### Part 2, continued: the text the screens show

5. **Panel title and picture tooltip are fixed keys.** `SocialPolicyPopup.xml` titles each ordinary
   branch panel with `TXT_KEY_POLICY_BRANCH_<X>_CAP` (the game's text is the name in capitals,
   `CIV5GameTextInfos_Jon.xml`) and gives the panel picture the tooltip
   `TXT_KEY_POLICY_BRANCH_<X>_HELP`. Neither reads the branch row. A new `Description` key therefore
   does not change the panel title; a mod must rewrite the game's `_CAP` key.
6. **The branch button's tooltip reads the row:** `Locale.ConvertTextKey(policyBranchInfo.Help)`, plus
   the "cannot unlock" lines (era from `Eras.Description`, religion, culture).
7. **The opening and finishing bonus policies are never drawn.** Only policies with a branch get an
   icon; the opener and finisher are described only in the branch's `_HELP` text, so a changed bonus is
   invisible unless that text is rewritten too.
8. **`Title`** is read for the leader's title (`GameInfo.PolicyBranchTypes[iDominantBranch].Title`, with
   the leader's and civilization's name keys as parameters).
9. **Ideologies:** the ideology screens read the row's `Description` (`ChooseIdeologyPopup.lua`,
   `SocialPolicyPopup.lua` "… ideology title"); no fixed branch key.
10. **Switching:** clicking a closed branch or a policy of one opens the switch confirmation
    (`BUTTONPOPUP_CONFIRM_POLICY_BRANCH_SWITCH`) instead of adopting, so the human player cannot adopt a
    policy of a closed branch from the screen; the latent double-effect (Part 2 of `PolicyBranch_Disables`,
    point 5) is reachable by computer players only.
