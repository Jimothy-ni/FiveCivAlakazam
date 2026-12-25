# What a leader says: Diplomacy_Responses

Backs the boxes for a leader's own diplomacy lines.

## Sources

- The game's code: the game code Firaxis released, as it was in June 2014 ([README.md](README.md) says more). The installed game is newer. Line
  numbers are of that version; `CvGameCoreDLL_Expansion2/` is left off file names.
- The installed game's Assets (read-only): the table's own definition `Gameplay/XML/Diplomacy/Civ5Diplomacy_Responses.xml`,
  the leader-screen scripts `DLC/Expansion2/UI/InGame/LeaderHead/LeaderHeadRoot.lua` and `DiscussionDialog.lua`, and the
  English dialogue texts (`Gameplay/XML/NewText/EN_US/LeaderDialog/`, `DLC/*/Gameplay/XML/Text/en_US/LeaderDialog/`).
- The rows: `docs/reference/civ5db/Diplomacy_Responses.csv` (649 rows). The English keys: `src/core/schema/gameTextKeys.generated.ts`.

How each fact is known is said with it: **read** (in the code or files above), **tested** (a 5CAM test runs it), or
**game test** (only Civilization V can settle it; listed in `docs/game-tests.md`).

## Diplomacy_Responses

### Part 1. How the game picks a line

1. **One query, by situation.** `CvGame::GetDiploResponse` (CvGame.cpp 5321-5381) runs
   `select Tag, Bias from Diplomacy_Responses, Language_en_US where (LeaderType = ? or LeaderType = 'GENERIC') and
   ResponseType = ? and Tag like Response` (5331) with the leader's Type and the situation. *Read; tested: the 5CAM tests
   run this very query on the modded database (tests/diplomacy.test.ts).*
2. **The leader is the leader's own Type.** `CvDiplomacyAI::GetDiploTextFromTag` passes
   `GetPlayer()->getLeaderInfo().GetType()` (CvDiplomacyAI.cpp 18153). Nothing reads the leader scene a civilization
   borrows: a new leader whose scene is Washington's says none of Washington's lines. *Read.*
3. **GENERIC rows are always mixed in.** The `or LeaderType = 'GENERIC'` makes the shared rows part of every leader's
   pool, not a fallback: a leader's own lines and the shared ones are picked from together. *Read; tested.*
4. **The `%` pattern.** `Tag like Response` matches every English text key against the row's Response with SQLite's
   LIKE: `%` is any run of characters, `_` any one character, ASCII letters match in either case, and there is no
   ESCAPE. So one row with `TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING%` brings in `_1`, `_2`, `_3`: the variants are
   simply every key the pattern matches. *Read; tested.*
   **Language.** Only `Language_en_US` is joined (the comment at 5329: it only looks for the tag), so a line counts only
   if its key has English text; the words a player reads come from `Localization::Lookup` in the player's own language
   (5369). What the game shows for a key with English text but none in the player's language is not in the source:
   game test G47. 5CAM writes every line in all ten of the game's languages: its translation where it has one, else its English.
5. **Bias.** Each matching tag is pushed into the pool Bias times (5359-5362) and one is picked uniformly
   (`getAsyncRandNum`, 5369). Bias defaults to 1 (`<Column name="Bias" type="integer" default="1" />`,
   Civ5Diplomacy_Responses.xml line 10); every one of the 649 rows has 1. Bias 0 puts nothing in the pool. *Read.*
   **Shared rows held twice.** 41 GENERIC rows are in the database twice: Gods and Kings inserts them
   (DLC/Expansion/Gameplay/XML/Diplomacy/Civ5Diplomacy_Responses_Expansion.xml) and Brave New World inserts them again
   (DLC/Expansion2/…/Civ5Diplomacy_Responses_Expansion2.xml; `RESPONSE_CAUGHT_YOUR_SPY` at lines 445 and 436). Each
   row adds its matching keys to the pool, so in 39 of the situations 5CAM offers, each shared line is in the pool
   twice and comes up twice as often as one of the leader's own lines. *Read; tested (sharedLineStats, and the game's
   query on the real database).* 5CAM counts the distinct shared lines and says they come up twice as
   often; it does not write Bias 2 to even them out.
6. **No line at all.** With an empty pool the response stays empty; the only reaction is a debug assert (5373-5378),
   which a released game does not show. The screen shows the text as it comes (`Controls.LeaderSpeech:SetText(
   szLeaderMessage )`, LeaderHeadRoot.lua 94), so the speech box is empty. *Read; game test G44.*
7. **Gaps.** After the lookup, `response << strOptionalKey1 << strOptionalKey2` (5370) fills `{1_…}` and `{2_…}` (the
   game's own texts write them `{1_CivName}`, `{1_MinorCivName:textkey}`, `{@1_CivAdjective}`); what a gap the code
   passes nothing for shows was not tried (game test G43). *Read.*
8. **The voice is not the text.** The code hands the screen the finished words and, separately, an animation
   (`LEADERHEAD_ANIM_INTRO`, CvDiplomacyAI.cpp 1762; `_DEFEATED`, 10219; `_DECLARE_WAR`, 5576): the engine cannot tie a
   spoken clip to a text key it never sees, so the voice comes with the leader scene. *Read (the engine's part is not
   in the source).*
9. **Lua.** `Game.GetDiploResponse(leader, situation)` is open to Lua (Lua/CvLuaGame.cpp 641-650), but no script of the
   game calls it (a search of every `.lua` under Assets finds none); the leader screens only show what the DLL sends
   (LeaderHeadRoot.lua 28-108, DiscussionDialog.lua 37-544). *Read.*

### Part 2. Which situations the game asks for

`CvDiplomacyAI::GetDiploStringForMessage` (CvDiplomacyAI.cpp 15167-16343) turns each message into a ResponseType;
`GetEndDoFMessage` (18098-18125, asked through END_WORK_WITH_US, 15474, sent at 10455) and `GetEndWorkAgainstSomeoneMessage` (18127-18138, asked through END_WORK_AGAINST_SOMEONE, 15484, which nothing sends) pick a few more. A
situation is **said** when some line of the DLL that is not a comment, and not inside `if(false)`, sends its message;
a scan by script gives the table of Part 7. 232 ResponseTypes appear in the code; the
game's rows name 233 (one more, `RESPONSE_SUSPECT_YOU_OF_SPYING`, that no code asks for).

- **199 are said** by the DLL itself.
- **5 more are very likely asked by the engine**, the game's trade screen (`ENGINE_ASKS`): no DLL line sends
  `TRADE_DEAL_UNCHANGED`, `TRADE_AI_MAKES_OFFER`, `TRADE_CANT_MATCH_OFFER`, `TRADE_NO_DEAL_POSSIBLE` or
  `TRADE_ACCEPT_HUMAN_CONCESSIONS`, but the DLL hands the engine exactly the two answers the first four tell apart
  ("good to begin with", "cannot match": `CvDllDealAI::DoEqualizeDealWithHuman`, CvDllDealAI.cpp 115, whose DLL
  callers throw both away, CvDealAI.cpp 3716/3762/3808), for the screen's "What would make this deal work?"
  (`UI.DoEqualizeDealWithHuman()`, DLC/Expansion2/UI/InGame/WorldView/TradeLogic.lua 886); the screen also has a state
  for amends (`DIPLO_UI_STATE_TRADE_HUMAN_OFFERS_CONCESSIONS`, TradeLogic.lua 87), and the engine may call
  `GetDiploStringForMessage` through the DLL's interface (CvDllInterfaces.h 971, in CvGameCoreDLLUtil/include). 5CAM
  offers these 204, the 5 with a note that the game's trade screen asks for them as far as is known (game test G46).
- **29 are never said:** the six "greeting after a denouncement or friendship" ones, the research-agreement and
  working-against greetings, `DOT_DOT_DOT`, `DOW_REGRET`, `PEACE_MADE_BY_HUMAN_GRACIOUS`, `DOF_AI_WAR_REQUEST`,
  `END_WORK_AGAINST_SOMEONE_DEFAULT` (its message is never sent), the two work-against answers, the two answers about a
  destroyed city-state and the four answers to a stern warning (the screens' handlers for those are commented out:
  DiscussionDialog.lua 121-131, 348-368, 711-720; the DLL's own case for the settling one is empty, CvDiplomacyAI.cpp
  16996-16999), `ATTACKED_BETRAYED` (its only sender is inside `if(false)`, 18007-18008), `SUSPECT_YOU_OF_SPYING`, and six whose words the DLL
  is ready to send but never chooses: `PLAN_RESEARCH_AGREEMENT`, `NOW_ENEMY`, `NOW_UNFORGIVABLE` and `COMPLIMENT`
  (the only line setting each statement is a comment: CvDiplomacyAI.cpp 13810, 13951, 13915, 14007), and
  `EXPANSION_SERIOUS_WARNING` and `PLOT_BUYING_SERIOUS_WARNING` (no line sets them). For all 29 the reason is the same: no DLL line sends them and no screen asks for them; the
  engine, which could not be read, is not ruled out (game test G46). They differ from the trade five in that nothing
  points to the engine: `DOT_DOT_DOT` is a second "what is your offer" the DLL never picks (it sends `LETS_HEAR_IT`),
  `DOW_REGRET` is a declaration of war, which only the DLL's `GetWarMessage` words (18044-18100) and it never returns
  that one, and `PEACE_MADE_BY_HUMAN_GRACIOUS` is in the code's own "Peace messages - DEPRECATED???" group, whose
  request for peace the DLL answers itself (16378-16420). 5CAM does not offer them; a hand-made row for one is a
  warning saying so (`NEVER_SAID`).
- **The 10 a game leader has rows for:** first greeting, defeat, the polite, neutral and hostile hello, the hostile
  army warning, the stern settling warning, a request, a luxury trade and an open-borders swap. Of the 43 game leaders:
  18 (the base game's) have rows for all 10, each with words; 17 have the 10 rows, of which 8 name keys the game's text
  does not have and give nothing; Haile Selassie has 9 rows, 7 of them empty; 7 have only the first greeting and the
  defeat. So 25 leaders have words only for the first greeting and the defeat, and say the shared lines elsewhere.
  *Read in the text files; tested (tests/diplomacy.test.ts counts Boudicca's empty rows; the run-time reader,
  src/main/civ5Game.ts, finds words for 230 rows in a full install).*
- **Two have no shared line:** the first greeting and the defeat (`SILENT_WHEN_EMPTY`, checked against the data by
  tests/diplomacy.test.ts). Every other said situation has at least one.

### Part 3. A situation with no line of the leader's own

The pool is then the shared lines alone, so the leader says what every leader says there; for the first greeting and
the defeat, which have none, the speech box is empty. Nothing falls back to the borrowed scene's leader (point 2). 5CAM says so in
the list's hint and under those two headings, and warns on a new leader (or a change that removes them) with no line
there. *Read; tested (the query on the modded database).*

### Part 4. How the game's leaders name their keys

`TXT_KEY_LEADER_<NAME>_<SITUATION>_<n>` mostly (`TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING_1`), but not consistently:
some rows have no `LEADER_` (`TXT_KEY_ALEXANDER_HOSTILE_AGGRESSIVE_MILITARY_WARNING%`), some a trailing `_%`
(`TXT_KEY_LEADER_GENGHIS_FIRSTGREETING_%`), one a misspelt name (`TXT_KEY_LEADER_ATILLA_…`), and the shared rows
`TXT_KEY_GENERIC_…%` or another key family (`TXT_KEY_DOF_AI_DENOUNCE_REQUEST%`). Several shared rows reuse one pattern
for more than one situation (`TXT_KEY_GENERIC_HUMAN_RESPONSE_PLEASED%` for three), and 41 shared rows are held twice
(Part 1, point 5). No game key is matched by two different patterns. A leader's text files also hold keys no row names (`…_DECLAREWAR_1`, `…_ATTACKED_1`, `…_GOODBYE_1`,
the trade and tribute lines): nothing in the code or the screens reads them. *Read.*

### Part 5. How 5CAM writes a line, and why

- **One row per line**, its Response the line's own key with no `%`: `TXT_KEY_<leader Type>_RESPONSE__<n>` on a new
  leader, `TXT_KEY_<prefix>_<change>_5CAM_RESPONSE__<n>` on a change to a game leader (the change's own key base, as its
  other words). By point 4, N rows with one key each give the same pool as one row with a `%` matching N keys, each line
  as likely as each of the leader's other lines and each shared line the game holds once (Bias left at 1, like every
  game row; a shared line held twice comes up twice as often, point 5). A row per line keeps the list model (one row, one
  key, removed on its own) and avoids the `%` trap: a pattern `…_GREETING_REPEAT%` would also take
  `…_GREETING_REPEAT_TOO_MUCH_1`.
- **Keys are collision-checked** (validate/collisions.ts `likeKeyClashes`): read as a LIKE pattern (`_` is any
  character, letters in any case) a key must match no other key of the game or the mod, and no game row's pattern may
  match it, or a line would be said by another leader or in another situation. *Tested.*
- **A change to a game leader** keeps the leader's rows (quoted in the game's words, read from the user's own install at run time and never shipped; counted when the game is not found), may remove one (a
  `DELETE` of that row) and adds its own rows; the shared rows are never touched (every leader reads them).

### Part 6. Text gaps by situation

| Gap | Situations (what the code passes) |
|---|---|
| `{1_…}` the city-state's name | MINOR_CIV_COMPETITION, WE_ATTACKED_YOUR_MINOR, HOSTILE_WE_ATTACKED_YOUR_MINOR, WE_BULLIED_YOUR_MINOR, HOSTILE_WE_BULLIED_YOUR_MINOR, ATTACKED_PROTECTED_CITY_STATE, BULLIED_PROTECTED_CITY_STATE, KILLED_PROTECTED_CITY_STATE (`GET_PLAYER(eMinorCiv).getNameKey()`, 10266-10404, 11092) |
| `{1_…}` city-state, `{2_…}` the leader's own civilization | DECLARATION_PROTECT_CITY_STATE, DECLARATION_ABANDON_CITY_STATE (the cases at 15608 and 15613 pass `GetPlayer()->getCivilizationShortDescriptionKey()` as key 2; senders 11435, 11452) |
| `{1_…}` another leader's name | COOP_WAR_REQUEST, COOP_WAR_TIME (10576, 10623), GREETING_COOP_WAR (the third leader's `getNameKey()`, 17916, passed at 17927) |
| `{1_…}` another civilization's name | DOF_AI_DENOUNCE_REQUEST, HUMAN_DOFED_FRIEND/ENEMY, HUMAN_DENOUNCED_FRIEND/ENEMY, HUMAN_DOF_SO_AI_DOF/DENOUNCE, HUMAN_DENOUNCE_SO_AI_DENOUNCE/DOF (`getCivilizationShortDescriptionKey()`, 10503, 11105-11196) |
| `{1_…}` the World Congress's name | WE_LIKE/DISLIKE_HUMAN_PROPOSAL, HUMAN_SUPPORTED_OUR_PROPOSAL, HUMAN_FOILED_OUR_PROPOSAL, HUMAN_SUPPORTED_OUR_HOSTING (11241-11291) |
| `{1_…}` the plotter's name, `{2_…}` the city | SHARE_INTRIGUE_DECEPTION, the four sneak-attack warnings (`{2_}` only for the two KNOWN_CITY ones; 10961-10993) |
| `{1_…}` the plotting civilization's adjective | WARNED_ABOUT_INTRIGUE (17560) |
| none | every other said situation. WORK_AGAINST_SOMEONE's case passes `strOptionalKey1`, but both senders give none (10475, 10526). |

5CAM's validation warns on a line with a gap the situation does not fill (`gapProblem`); the heading of each
situation says what it fills.

### Part 7. Every situation

From that scan: where the code asks for it, which lines send it (the first three), what it
fills, how many shared lines the game's text gives it (counted from the English dialogue files, scenarios left out),
and how many game leaders have a row for it.

| Situation (ResponseType) | 5CAM words | Asked by (CvDiplomacyAI.cpp) | Sent from (CvDiplomacyAI.cpp unless named) | Fills | Shared lines | Game leaders with a row |
|---|---|---|---|---|---|---|
| RESPONSE_AGGRESSIVE_MILITARY_WARNING | Warning you about your army near their border | AGGRESSIVE_MILITARY_WARNING (15414) | 10251 | — | 1 | 0 |
| RESPONSE_AGGRESSIVE_MILITARY_WARNING_BAD | When you answer the army warning with a threat | HUMAN_AGGRESSIVE_MILITARY_WARNING_BAD (15711) | 16786 | — | 1 | 0 |
| RESPONSE_AGGRESSIVE_MILITARY_WARNING_GOOD | When you answer the army warning peacefully | HUMAN_AGGRESSIVE_MILITARY_WARNING_GOOD (15716) | 16769 | — | 1 | 0 |
| RESPONSE_AI_DOF_BACKSTAB | Denouncing you after being your friend | AI_DOF_BACKSTAB (16060) | 10490 | — | 2 | 0 |
| RESPONSE_ATTACKED_EXCITED | When you declare war on them while they seek to conquer the world | ATTACKED_EXCITED (15957) | 18025 | — | 4 | 0 |
| RESPONSE_ATTACKED_HOSTILE | When you declare war on them | ATTACKED_HOSTILE (15942) | 18040 | — | 5 | 0 |
| RESPONSE_ATTACKED_MILITARY_PROMISE_BROKEN | When you declare war on them after promising not to | ATTACKED_MILITARY_PROMISE_BROKEN (15982) | 17995 | — | 1 | 0 |
| RESPONSE_ATTACKED_PROTECTED_CITY_STATE | Warning you for attacking a city-state they protect | HUMAN_ATTACKED_PROTECTED_CITY_STATE (15761) | 10285 | key 1 | 1 | 0 |
| RESPONSE_ATTACKED_SAD | When you declare war on them though they were your friend | ATTACKED_SAD (15972) | 18002 | — | 4 | 0 |
| RESPONSE_ATTACKED_STRONG_EXCITED | When you declare war on them while they seek to conquer the world and are stronger | ATTACKED_STRONG_EXCITED (15967) | 18018 | — | 5 | 0 |
| RESPONSE_ATTACKED_STRONG_HOSTILE | When you declare war on them, though they are stronger | ATTACKED_STRONG_HOSTILE (15952) | 18033 | — | 12 | 0 |
| RESPONSE_ATTACKED_WEAK_EXCITED | When you declare war on them while they seek to conquer the world and are weaker | ATTACKED_WEAK_EXCITED (15962) | 18022 | — | 5 | 0 |
| RESPONSE_ATTACKED_WEAK_HOSTILE | When you declare war on them, though they are weaker | ATTACKED_WEAK_HOSTILE (15947) | 18037 | — | 10 | 0 |
| RESPONSE_BOOT_KISSING | Flattering you out of fear | BOOT_KISSING (15559) | 11071 | — | 2 | 0 |
| RESPONSE_BULLIED_PROTECTED_CITY_STATE | Warning you for bullying a city-state they protect | HUMAN_BULLIED_PROTECTED_CITY_STATE (15791) | 10302 | key 1 | 4 | 0 |
| RESPONSE_CAUGHT_YOUR_SPY | When they catch your spy | CAUGHT_YOUR_SPY (16160) | 10905 | — | 4 | 0 |
| RESPONSE_CIVIL_RESISTANCE_ON_AI_BY_AUTOCRACY | Complaining that your Autocracy unsettles their people | YOUR_IDEOLOGY_CAUSING_CIVIL_UNREST_AUTOCRACY (16304) | 11317 | — | 1 | 0 |
| RESPONSE_CIVIL_RESISTANCE_ON_AI_BY_FREEDOM | Complaining that your Freedom unsettles their people | YOUR_IDEOLOGY_CAUSING_CIVIL_UNREST_FREEDOM (16298) | 11301 | — | 1 | 0 |
| RESPONSE_CIVIL_RESISTANCE_ON_AI_BY_ORDER | Complaining that your Order unsettles their people | YOUR_IDEOLOGY_CAUSING_CIVIL_UNREST_ORDER (16301) | 11309 | — | 1 | 0 |
| RESPONSE_CIVIL_RESISTANCE_ON_HUMAN_BY_AUTOCRACY | Telling you their Autocracy unsettles your people | OUR_IDEOLOGY_CAUSING_CIVIL_UNREST_AUTOCRACY (16313) | 11341 | — | 1 | 0 |
| RESPONSE_CIVIL_RESISTANCE_ON_HUMAN_BY_FREEDOM | Telling you their Freedom unsettles your people | OUR_IDEOLOGY_CAUSING_CIVIL_UNREST_FREEDOM (16307) | 11325 | — | 1 | 0 |
| RESPONSE_CIVIL_RESISTANCE_ON_HUMAN_BY_ORDER | Telling you their Order unsettles your people | OUR_IDEOLOGY_CAUSING_CIVIL_UNREST_ORDER (16310) | 11333 | — | 1 | 0 |
| RESPONSE_CONFRONT_YOU_KILLED_MY_SPY | When you confront them about their spy | CONFRONT_YOU_KILLED_MY_SPY (16174) | 15138 | — | 2 | 0 |
| RESPONSE_COOP_WAR_NO | Refusing to join your war | COOP_WAR_NO (15662) | 17246 | — | 3 | 0 |
| RESPONSE_COOP_WAR_REQUEST | Asking you to join a war | COOP_WAR_REQUEST (15489) | 10577 | key 1 | 3 | 0 |
| RESPONSE_COOP_WAR_SOON | Agreeing to join your war in a few turns | COOP_WAR_SOON (15667) | 17237 | — | 1 | 0 |
| RESPONSE_COOP_WAR_TIME | Saying it is time for the war you planned together | COOP_WAR_TIME (15494) | 10624 | key 1 | 1 | 0 |
| RESPONSE_COOP_WAR_YES | Agreeing to join your war | COOP_WAR_YES (15657) | 17228 | — | 1 | 0 |
| RESPONSE_CULTURE_BOMBED | When you take their tiles with a Great General’s citadel | CULTURE_BOMBED (15599) | CvUnit.cpp:8065 | — | 2 | 0 |
| RESPONSE_DECLARATION_ABANDON_CITY_STATE | Telling the world they no longer protect a city-state | DECLARATION_ABANDON_CITY_STATE (15613) | 11452 | key 1, its own civ name | 1 | 0 |
| RESPONSE_DECLARATION_PROTECT_CITY_STATE | Telling the world they now protect a city-state | DECLARATION_PROTECT_CITY_STATE (15608) | 11435 | key 1, its own civ name | 1 | 0 |
| RESPONSE_DEFEATED | When you defeat them | DEFEATED (15189) | 10218 | — | 0 | 43 |
| RESPONSE_DEMAND | Demanding something from you | DEMAND (15353) | 10639 | — | 1 | 0 |
| RESPONSE_DISAPPOINTED | Saying they are disappointed in you | DISAPPOINTED (15584) | 16692, 16744, 17114 | — | 3 | 0 |
| RESPONSE_DOF_AI_DENOUNCE_REQUEST | Asking you, as a friend, to denounce someone | DOF_AI_DENOUNCE_REQUEST (16045) | 10508 | key 1 | 1 | 0 |
| RESPONSE_DOF_NOT_HONORED | When you, their friend, did not do what they asked | DOF_NOT_HONORED (16055) | 17464 | — | 2 | 0 |
| RESPONSE_DONT_SETTLE_NO | Refusing to stop settling near you | DONT_SETTLE_NO (15632) | 16480 | — | 4 | 0 |
| RESPONSE_DONT_SETTLE_YES | Agreeing not to settle near you | DONT_SETTLE_YES (15627) | 16475 | — | 2 | 0 |
| RESPONSE_DOW_BETRAYAL | Declaring war on you after seeming friendly | DOW_BETRAYAL (16021) | 18067 | — | 4 | 0 |
| RESPONSE_DOW_DESPERATE | Declaring war on you out of desperation | DOW_DESPERATE (16016) | 18078 | — | 8 | 0 |
| RESPONSE_DOW_GENERIC | Declaring war on you | DOW_GENERIC (15996) | 18091 | — | 3 | 0 |
| RESPONSE_DOW_LAND | Declaring war on you over land | DOW_LAND (16001) | 18073 | — | 3 | 0 |
| RESPONSE_DOW_OPPORTUNITY | Declaring war on you because you are weak | DOW_OPPORTUNITY (16011) | 18088 | — | 8 | 0 |
| RESPONSE_DOW_WEAK_BETRAYAL | Declaring war on you after seeming friendly, though you are stronger | DOW_WEAK_BETRAYAL (16026) | 18063 | — | 1 | 0 |
| RESPONSE_DOW_WORLD_CONQUEST | Declaring war on you to conquer the world | DOW_WORLD_CONQUEST (16006) | 18083 | — | 6 | 0 |
| RESPONSE_EMBASSY_EXCHANGE | Offering to swap embassies | EMBASSY_EXCHANGE (15368) | 10700 | — | 2 | 0 |
| RESPONSE_EMBASSY_OFFER | Asking to open an embassy with you | EMBASSY_OFFER (15372) | 10718 | — | 2 | 0 |
| RESPONSE_END_WORK_WITH_US_DEFAULT | Ending your friendship | GetEndDoFMessage (18121) | via END_WORK_WITH_US, 10455 | — | 2 | 0 |
| RESPONSE_END_WORK_WITH_US_LAND | Ending your friendship over land | GetEndDoFMessage (18113) | via END_WORK_WITH_US, 10455 | — | 1 | 0 |
| RESPONSE_END_WORK_WITH_US_MINORS | Ending your friendship over city-states | GetEndDoFMessage (18110) | via END_WORK_WITH_US, 10455 | — | 1 | 0 |
| RESPONSE_END_WORK_WITH_US_VICTORY | Ending your friendship over your race to win | GetEndDoFMessage (18119) | via END_WORK_WITH_US, 10455 | — | 1 | 0 |
| RESPONSE_END_WORK_WITH_US_WARMONGER | Ending your friendship over your warmongering | GetEndDoFMessage (18107) | via END_WORK_WITH_US, 10455 | — | 1 | 0 |
| RESPONSE_END_WORK_WITH_US_WONDERS | Ending your friendship over wonders | GetEndDoFMessage (18116) | via END_WORK_WITH_US, 10455 | — | 1 | 0 |
| RESPONSE_EXPANSION_BROKEN_PROMISE | When you break your promise not to settle near them | EXPANSION_BROKEN_PROMISE (15429) | 10333 | — | 1 | 0 |
| RESPONSE_EXPANSION_WARNING | Warning you about settling near them | EXPANSION_WARNING (15424) | 10323 | — | 4 | 0 |
| RESPONSE_FIRST_GREETING | When you first meet | INTRO (15184) | 1761 | — | 0 | 43 |
| RESPONSE_GREETING_AGGRESSIVE_EXPANSION | Greeting you, about your cities near theirs | GREETING_AGGRESSIVE_EXPANSION (15294) | 17810 | — | 1 | 0 |
| RESPONSE_GREETING_AGGRESSIVE_MILITARY | Greeting you, about your army near their border | GREETING_AGGRESSIVE_MILITARY (15284) | 17800 | — | 1 | 0 |
| RESPONSE_GREETING_AGGRESSIVE_PLOT_BUYING | Greeting you, about the tiles you buy near them | GREETING_AGGRESSIVE_PLOT_BUYING (15304) | 17817 | — | 1 | 0 |
| RESPONSE_GREETING_AT_WAR_HOSTILE | Greeting you at war with them | GREETING_AT_WAR_HOSTILE (15234) | 17743 | — | 3 | 0 |
| RESPONSE_GREETING_AT_WAR_WANTS_PEACE | Greeting you at war with them, wanting peace | GREETING_AT_WAR_WANTS_PEACE (15229) | 17739 | — | 3 | 0 |
| RESPONSE_GREETING_BROKEN_MILITARY_PROMISE | Greeting you after you broke a promise about your army | GREETING_BROKEN_MILITARY_PROMISE (15249) | 17757 | — | 1 | 0 |
| RESPONSE_GREETING_COOP_WAR | Greeting you while you plan or fight a war together | GREETING_COOP_WAR (15264) | 17783, 17900 | key 1 | 3 | 0 |
| RESPONSE_GREETING_DESTRUCTION_LOOMS | Greeting you while you are crushing them in a war | GREETING_DESTRUCTION_LOOMS (15224) | 17731 | — | 2 | 0 |
| RESPONSE_GREETING_FRIENDLY_STRONG_ECONOMY | Greeting you, admiring your wealth | GREETING_FRIENDLY_STRONG_ECONOMY (15314) | 17836 | — | 1 | 0 |
| RESPONSE_GREETING_FRIENDLY_STRONG_MILITARY | Greeting you, admiring your army | GREETING_FRIENDLY_STRONG_MILITARY (15309) | 17832 | — | 1 | 0 |
| RESPONSE_GREETING_HOSTILE_AGGRESSIVE_EXPANSION | Greeting you, about your cities near theirs, hostile | GREETING_HOSTILE_AGGRESSIVE_EXPANSION (15289) | 17808 | — | 1 | 0 |
| RESPONSE_GREETING_HOSTILE_AGGRESSIVE_MILITARY | Greeting you, about your army near their border, hostile | GREETING_HOSTILE_AGGRESSIVE_MILITARY (15279) | 17798 | — | 1 | 0 |
| RESPONSE_GREETING_HOSTILE_AGGRESSIVE_PLOT_BUYING | Greeting you, about the tiles you buy near them, hostile | GREETING_HOSTILE_AGGRESSIVE_PLOT_BUYING (15299) | 17815 | — | 1 | 0 |
| RESPONSE_GREETING_HOSTILE_HELLO | Greeting you, hostile | GREETING_HOSTILE_HELLO (15219) | 17848 | — | 5 | 36 |
| RESPONSE_GREETING_HOSTILE_HUMAN_AT_WAR | Greeting you while you are at war with someone, hostile | GREETING_HOSTILE_HUMAN_AT_WAR (15269) | 17790 | — | 1 | 0 |
| RESPONSE_GREETING_HOSTILE_HUMAN_FEW_CITIES | Greeting you, mocking your few cities | GREETING_HOSTILE_HUMAN_FEW_CITIES (15319) | 17852 | — | 1 | 0 |
| RESPONSE_GREETING_HOSTILE_HUMAN_IS_WARMONGER | Greeting you, calling you a warmonger | GREETING_HOSTILE_HUMAN_IS_WARMONGER (15329) | 17860 | — | 1 | 0 |
| RESPONSE_GREETING_HOSTILE_HUMAN_SMALL_ARMY | Greeting you, mocking your small army | GREETING_HOSTILE_HUMAN_SMALL_ARMY (15324) | 17856 | — | 1 | 0 |
| RESPONSE_GREETING_HOSTILE_REPEAT | Greeting you again soon after, hostile | GREETING_HOSTILE_REPEAT (15204) | 17717 | — | 2 | 0 |
| RESPONSE_GREETING_HUMAN_AT_WAR | Greeting you while you are at war with someone | GREETING_HUMAN_AT_WAR (15274) | 17792 | — | 1 | 0 |
| RESPONSE_GREETING_NEUTRAL_HELLO | Greeting you, neutral | GREETING_NEUTRAL_HELLO (15214) | 17839, 17931 | — | 5 | 36 |
| RESPONSE_GREETING_POLITE_HELLO | Greeting you, friendly | GREETING_FRIENDLY_HELLO (15209) | 17828 | — | 4 | 36 |
| RESPONSE_GREETING_REPEAT | Greeting you again soon after | GREETING_REPEAT (15199) | 17719 | — | 2 | 0 |
| RESPONSE_GREETING_REPEAT_TOO_MUCH | When you call on them too often | GREETING_REPEAT_TOO_MUCH (15194) | 17712 | — | 1 | 0 |
| RESPONSE_GREETING_WILL_ACCEPT_SURRENDER | Greeting you at war with them, ready to take your surrender | GREETING_WILL_ACCEPT_SURRENDER (15239) | 17735 | — | 6 | 0 |
| RESPONSE_GREETING_WORKING_WITH | Greeting you as a declared friend | GREETING_WORKING_WITH (15254) | 17762 | — | 1 | 0 |
| RESPONSE_HOSTILE_AGGRESSIVE_MILITARY_WARNING | Warning you about your army near their border, hostile | HOSTILE_AGGRESSIVE_MILITARY_WARNING (15409) | 10249 | — | 1 | 36 |
| RESPONSE_HOSTILE_AGGRESSIVE_MILITARY_WARNING_BAD | When you answer the army warning with a threat, hostile | HUMAN_HOSTILE_AGGRESSIVE_MILITARY_WARNING_BAD (15701) | 16784 | — | 1 | 0 |
| RESPONSE_HOSTILE_AGGRESSIVE_MILITARY_WARNING_GOOD | When you answer the army warning peacefully, hostile | HUMAN_HOSTILE_AGGRESSIVE_MILITARY_WARNING_GOOD (15706) | 16767 | — | 1 | 0 |
| RESPONSE_HOSTILE_WE_ATTACKED_MINOR_BAD | When you vow revenge for their attack on that city-state, hostile | HUMAN_HOSTILE_WE_ATTACKED_MINOR_BAD (15721) | 16807, 16817, 16847 | — | 1 | 0 |
| RESPONSE_HOSTILE_WE_ATTACKED_MINOR_GOOD | When you let their attack on that city-state go, hostile | HUMAN_HOSTILE_WE_ATTACKED_MINOR_GOOD (15726) | 16832 | — | 1 | 0 |
| RESPONSE_HOSTILE_WE_ATTACKED_YOUR_MINOR | Telling you they attacked a city-state you are friends with, hostile | HOSTILE_WE_ATTACKED_YOUR_MINOR (15449) | 10379 | key 1 | 2 | 0 |
| RESPONSE_HOSTILE_WE_BULLIED_MINOR_BAD | When you vow revenge for their bullying of that city-state, hostile | HUMAN_HOSTILE_WE_BULLIED_MINOR_BAD (15741) | 16910 | — | 2 | 0 |
| RESPONSE_HOSTILE_WE_BULLIED_MINOR_GOOD | When you let their bullying of that city-state go, hostile | HUMAN_HOSTILE_WE_BULLIED_MINOR_GOOD (15746) | 16895 | — | 2 | 0 |
| RESPONSE_HOSTILE_WE_BULLIED_YOUR_MINOR | Telling you they bullied a city-state you protect, hostile | HOSTILE_WE_BULLIED_YOUR_MINOR (15459) | 10402 | key 1 | 4 | 0 |
| RESPONSE_HUMAN_ATTACKED_MINOR_BAD | When you refuse to stop attacking that city-state | HUMAN_ATTACKED_MINOR_BAD (15766) | 16935 | — | 4 | 0 |
| RESPONSE_HUMAN_ATTACKED_MINOR_GOOD | When you agree to stop attacking that city-state | HUMAN_ATTACKED_MINOR_GOOD (15771) | 16946 | — | 1 | 0 |
| RESPONSE_HUMAN_BULLIED_MINOR_BAD | When you refuse to stop bullying that city-state | HUMAN_BULLIED_MINOR_BAD (15796) | 16976 | — | 8 | 0 |
| RESPONSE_HUMAN_BULLIED_MINOR_GOOD | When you agree to stop bullying that city-state | HUMAN_BULLIED_MINOR_GOOD (15801) | 16987 | — | 2 | 0 |
| RESPONSE_HUMAN_CAUGHT_YOUR_SPY_BAD | When you refuse to stop spying on them | HUMAN_CAUGHT_YOUR_SPY_BAD (16187) | 17490 | — | 2 | 0 |
| RESPONSE_HUMAN_CAUGHT_YOUR_SPY_GOOD | When you agree to stop spying on them | HUMAN_CAUGHT_YOUR_SPY_GOOD (16183) | 17500 | — | 2 | 0 |
| RESPONSE_HUMAN_DEMAND_REFUSE_HOSTILE | Refusing your demand, hostile | HUMAN_DEMAND_REFUSE_HOSTILE (15682) | 17390 | — | 5 | 0 |
| RESPONSE_HUMAN_DEMAND_REFUSE_TOO_MUCH | Refusing your demand: you ask too much | HUMAN_DEMAND_REFUSE_TOO_MUCH (15687) | 17393 | — | 3 | 0 |
| RESPONSE_HUMAN_DEMAND_REFUSE_TOO_SOON | Refusing your demand: you asked too recently | HUMAN_DEMAND_REFUSE_TOO_SOON (15692) | 17396 | — | 3 | 0 |
| RESPONSE_HUMAN_DEMAND_REFUSE_WEAK | Refusing your demand: you are not strong or close enough | HUMAN_DEMAND_REFUSE_WEAK (15677) | 17387 | — | 4 | 0 |
| RESPONSE_HUMAN_DEMAND_YES | Giving in to your demand | HUMAN_DEMAND_YES (15672) | 17380 | — | 3 | 0 |
| RESPONSE_HUMAN_DENOUNCED_ENEMY | When you denounce their enemy | HUMAN_DENOUNCED_ENEMY (16085) | 11132 | key 1 | 1 | 0 |
| RESPONSE_HUMAN_DENOUNCED_FRIEND | When you denounce their friend | HUMAN_DENOUNCED_FRIEND (16080) | 11119 | key 1 | 1 | 0 |
| RESPONSE_HUMAN_DENOUNCE_SO_AI_DENOUNCE | Denouncing someone because you did | HUMAN_DENOUNCE_SO_AI_DENOUNCE (16095) | 11184 | key 1 | 1 | 0 |
| RESPONSE_HUMAN_DENOUNCE_SO_AI_DOF | Befriending someone because you denounced them | HUMAN_DENOUNCE_SO_AI_DOF (16105) | 11158 | key 1 | 1 | 0 |
| RESPONSE_HUMAN_DOFED_ENEMY | When you befriend their enemy | HUMAN_DOFED_ENEMY (16075) | 11106 | key 1 | 1 | 0 |
| RESPONSE_HUMAN_DOFED_FRIEND | When you befriend their friend | HUMAN_DOFED_FRIEND (16070) | 11145 | key 1 | 1 | 0 |
| RESPONSE_HUMAN_DOF_SO_AI_DENOUNCE | Denouncing someone because you befriended them | HUMAN_DOF_SO_AI_DENOUNCE (16100) | 11171 | key 1 | 1 | 0 |
| RESPONSE_HUMAN_DOF_SO_AI_DOF | Befriending someone because you did | HUMAN_DOF_SO_AI_DOF (16090) | 11197 | key 1 | 1 | 0 |
| RESPONSE_HUMAN_EXPANSION_WARNING_BAD | When you refuse to stop settling near them | HUMAN_EXPANSION_WARNING_BAD (15816) | 17021 | — | 4 | 0 |
| RESPONSE_HUMAN_EXPANSION_WARNING_GOOD | When you promise not to settle near them | HUMAN_EXPANSION_WARNING_GOOD (15821) | 17033 | — | 1 | 0 |
| RESPONSE_HUMAN_FOILED_OUR_PROPOSAL | When you voted down their proposal | THEY_FOILED_OUR_PROPOSAL (16289) | 11276 | key 1 | 2 | 0 |
| RESPONSE_HUMAN_KILLED_MY_SPY_FORGIVEN | When you forgive their spy | HUMAN_KILLED_MY_SPY_FORGIVEN (16231) | 17530 | — | 2 | 0 |
| RESPONSE_HUMAN_KILLED_MY_SPY_UNFORGIVEN | When you do not forgive their spy | HUMAN_KILLED_MY_SPY_UNFORGIVEN (16226) | 17520 | — | 2 | 0 |
| RESPONSE_HUMAN_PLOT_BUYING_WARNING_BAD | When you refuse to stop buying tiles near them | HUMAN_PLOT_BUYING_WARNING_BAD (15836) | 17067 | — | 4 | 0 |
| RESPONSE_HUMAN_PLOT_BUYING_WARNING_GOOD | When you promise not to buy tiles near them | HUMAN_PLOT_BUYING_WARNING_GOOD (15841) | 17079 | — | 1 | 0 |
| RESPONSE_HUMAN_STOP_CONVERSIONS_AGREE | Agreeing to stop spreading their religion to you | STOP_CONVERSIONS_AGREE (16244) | 16574 | — | 2 | 0 |
| RESPONSE_HUMAN_STOP_CONVERSIONS_BAD | When you refuse to stop spreading your religion to them | HUMAN_STOP_CONVERSIONS_BAD (16239) | 17580 | — | 2 | 0 |
| RESPONSE_HUMAN_STOP_CONVERSIONS_DISAGREE | Refusing to stop spreading their religion to you | STOP_CONVERSIONS_DISAGREE (16249) | 16579 | — | 2 | 0 |
| RESPONSE_HUMAN_STOP_CONVERSIONS_GOOD | When you agree to stop spreading your religion to them | HUMAN_STOP_CONVERSIONS_GOOD (16235) | 17592 | — | 2 | 0 |
| RESPONSE_HUMAN_STOP_DIGGING_BAD | When you refuse to stop digging in their land | HUMAN_STOP_DIGGING_BAD (16265) | 17614 | — | 1 | 0 |
| RESPONSE_HUMAN_STOP_DIGGING_GOOD | When you agree to stop digging in their land | HUMAN_STOP_DIGGING_GOOD (16269) | 17626 | — | 1 | 0 |
| RESPONSE_HUMAN_SUPPORTED_OUR_HOSTING | Thanking you for voting them host | THEY_SUPPORTED_OUR_HOSTING (16293) | 11291 | key 1 | 1 | 0 |
| RESPONSE_HUMAN_SUPPORTED_OUR_PROPOSAL | Thanking you for backing their proposal | THEY_SUPPORTED_OUR_PROPOSAL (16285) | 11266 | key 1 | 2 | 0 |
| RESPONSE_INFLUENTIAL_ON_AI | When your culture becomes influential over them | YOUR_CULTURE_INFLUENTIAL (16325) | 11373 | — | 1 | 0 |
| RESPONSE_INFLUENTIAL_ON_HUMAN | When their culture becomes influential over you | OUR_CULTURE_INFLUENTIAL (16328) | 11381 | — | 1 | 0 |
| RESPONSE_INSULT_BULLY | Insulting you for attacking city-states | INSULT_BULLY (15529) | 17954 | — | 1 | 0 |
| RESPONSE_INSULT_CITIES | Insulting you over your few cities | INSULT_CITIES (15539) | 17962 | — | 1 | 0 |
| RESPONSE_INSULT_CULTURE | Insulting your culture | INSULT_CULTURE (15549) | 17970 | — | 2 | 0 |
| RESPONSE_INSULT_GENERIC | Insulting you | INSULT_GENERIC (15514) | 17981 | — | 4 | 0 |
| RESPONSE_INSULT_MILITARY | Insulting your army | INSULT_MILITARY (15519) | 17946 | — | 2 | 0 |
| RESPONSE_INSULT_NUKE | Insulting you for having no nuclear weapons | INSULT_NUKE (15524) | 17950 | — | 1 | 0 |
| RESPONSE_INSULT_POPULATION | Insulting you over your small population | INSULT_POPULATION (15544) | 17966 | — | 1 | 0 |
| RESPONSE_INSULT_UNHAPPINESS | Insulting you over your unhappy people | INSULT_UNHAPPINESS (15534) | 17958 | — | 2 | 0 |
| RESPONSE_KILLED_MY_SPY | When you kill their spy | KILLED_MY_SPY (16170) | 10925 | — | 2 | 0 |
| RESPONSE_KILLED_PROTECTED_CITY_STATE | When you destroy a city-state they protect | HUMAN_KILLED_PROTECTED_CITY_STATE (15776) | 10268 | key 1 | 1 | 0 |
| RESPONSE_KILLED_YOUR_SPY | When they kill your spy | KILLED_YOUR_SPY (16165) | 10915 | — | 2 | 0 |
| RESPONSE_LETS_HEAR_IT | When you press Discuss: asking what you want to say | LETS_HEAR_IT (15343) | 16433 | — | 2 | 0 |
| RESPONSE_LUXURY_TRADE | Offering to trade luxuries | LUXURY_TRADE (15363) | 10681 | — | 1 | 36 |
| RESPONSE_MINOR_CIV_COMPETITION | Warning you away from a city-state they want | MINOR_CIV_COMPETITION (15569) | 11094 | key 1 | 2 | 0 |
| RESPONSE_NO_PEACE | Refusing your request for peace | NO_PEACE (15860) | 16417 | — | 3 | 0 |
| RESPONSE_OPEN_BORDERS_EXCHANGE | Offering to swap open borders | OPEN_BORDERS_EXCHANGE (15377) | 10737 | — | 2 | 35 |
| RESPONSE_OPEN_BORDERS_OFFER | Asking you for open borders | OPEN_BORDERS_OFFER (15382) | 10757 | — | 1 | 0 |
| RESPONSE_PEACE_OFFER | Offering you peace | PEACE_OFFER (15348) | 11392 | — | 3 | 0 |
| RESPONSE_PEACE_WHAT_WILL_HUMAN_OFFER | When you ask for peace: asking what you offer | PEACE_WHAT_WILL_HUMAN_OFFER (15850) | 16407 | — | 3 | 0 |
| RESPONSE_PLEASED | Saying they are pleased with you | PLEASED (15574) | 17105, 17283, 17294 | — | 4 | 0 |
| RESPONSE_PLOT_BUYING_BROKEN_PROMISE | When you break your promise not to buy tiles near them | PLOT_BUYING_BROKEN_PROMISE (15444) | 10363 | — | 2 | 0 |
| RESPONSE_PLOT_BUYING_WARNING | Warning you about buying tiles near them | PLOT_BUYING_WARNING (15439) | 10353 | — | 1 | 0 |
| RESPONSE_RENEW_DEAL | Offering to renew a deal | RENEW_DEAL (15396) | 10829 | — | 2 | 0 |
| RESPONSE_REPEAT_NO | Still saying no to something you asked before | REPEAT_NO (15622) | 16450, 16499, 16645 | — | 1 | 0 |
| RESPONSE_REPEAT_TRADE | When you offer a turned-down deal again | REPEAT_TRADE (15879) | CvDealAI.cpp:175 | — | 3 | 0 |
| RESPONSE_REPEAT_TRADE_TOO_MUCH | When you keep offering a turned-down deal | REPEAT_TRADE_TOO_MUCH (15874) | CvDealAI.cpp:171 | — | 1 | 0 |
| RESPONSE_REQUEST | Asking you for a gift | REQUEST (15358) | 10660 | — | 3 | 36 |
| RESPONSE_RESEARCH_AGREEMENT_OFFER | Offering a research agreement | RESEARCH_AGREEMENT_OFFER (15392) | 10794 | — | 1 | 0 |
| RESPONSE_RESPONSE_TO_BEING_DENOUNCED | When you denounce them | RESPONSE_TO_BEING_DENOUNCED (16065) | 17170 | — | 4 | 0 |
| RESPONSE_RETURNED_CIVILIAN | Thanking you for returning a captured worker or settler | RETURNED_CIVILIAN (15594) | 20966 | — | 3 | 0 |
| RESPONSE_SAME_POLICIES_AUTOCRACY | Welcoming you to Autocracy, their ideology | SAME_POLICIES_AUTOCRACY (16151) | 11226 | — | 2 | 0 |
| RESPONSE_SAME_POLICIES_FREEDOM | Welcoming you to Freedom, their ideology | SAME_POLICIES_FREEDOM (16145) | 11208 | — | 2 | 0 |
| RESPONSE_SAME_POLICIES_ORDER | Welcoming you to Order, their ideology | SAME_POLICIES_ORDER (16148) | 11217 | — | 2 | 0 |
| RESPONSE_SHARE_INTRIGUE_AMPHIBIOUS_SNEAK_ATTACK_KNOWN_CITY | Warning you of a sneak attack by sea on one of your cities | SHARE_INTRIGUE_AMPHIBIOUS_SNEAK_ATTACK_KNOWN_CITY (16217) | 10985 | key 1, key 2 | 2 | 0 |
| RESPONSE_SHARE_INTRIGUE_AMPHIBIOUS_SNEAK_ATTACK_UNKNOWN_CITY | Warning you of a sneak attack by sea | SHARE_INTRIGUE_AMPHIBIOUS_SNEAK_ATTACK_UNKNOWN_CITY (16221) | 10989 | key 1 | 2 | 0 |
| RESPONSE_SHARE_INTRIGUE_ARMY_SNEAK_ATTACK_KNOWN_CITY | Warning you of a sneak attack by land on one of your cities | SHARE_INTRIGUE_ARMY_SNEAK_ATTACK_KNOWN_CITY (16209) | 10975 | key 1, key 2 | 2 | 0 |
| RESPONSE_SHARE_INTRIGUE_ARMY_SNEAK_ATTACK_UNKNOWN_CITY | Warning you of a sneak attack by land | SHARE_INTRIGUE_ARMY_SNEAK_ATTACK_UNKNOWN_CITY (16213) | 10979 | key 1 | 2 | 0 |
| RESPONSE_SHARE_INTRIGUE_DECEPTION | Warning you that someone is plotting against you | SHARE_INTRIGUE (16205) | 10993 | key 1 | 2 | 0 |
| RESPONSE_SO_BE_IT | When you refuse their demand and they let it go | SO_BE_IT (15589) | 16727 | — | 3 | 0 |
| RESPONSE_STOP_CONVERSIONS | Asking you to stop spreading your religion to them | STOP_CONVERSIONS (16179) | 11019 | — | 2 | 0 |
| RESPONSE_STOP_DIGGING | Asking you to stop digging up artifacts in their land | STOP_DIGGING (16253) | 11029 | — | 1 | 0 |
| RESPONSE_STOP_DIGGING_AGREE | Agreeing to stop digging in your land | STOP_DIGGING_AGREE (16257) | 16608 | — | 1 | 0 |
| RESPONSE_STOP_DIGGING_DISAGREE | Refusing to stop digging in your land | STOP_DIGGING_DISAGREE (16261) | 16613 | — | 1 | 0 |
| RESPONSE_STOP_SPYING_NO | Refusing to stop spying on you | STOP_SPYING_NO (16197) | 16544 | — | 2 | 0 |
| RESPONSE_STOP_SPYING_YES | Agreeing to stop spying on you | STOP_SPYING_YES (16192) | 16539 | — | 2 | 0 |
| RESPONSE_SWITCHED_TO_AUTOCRACY | When you switch to Autocracy, their ideology | SWITCH_OUR_IDEOLOGY_AUTOCRACY (16322) | 11365 | — | 1 | 0 |
| RESPONSE_SWITCHED_TO_FREEDOM | When you switch to Freedom, their ideology | SWITCH_OUR_IDEOLOGY_FREEDOM (16316) | 11349 | — | 1 | 0 |
| RESPONSE_SWITCHED_TO_ORDER | When you switch to Order, their ideology | SWITCH_OUR_IDEOLOGY_ORDER (16319) | 11357 | — | 1 | 0 |
| RESPONSE_THANKFUL | Thanking you for giving what they asked | THANKFUL (15579) | CvDealAI.cpp:236 | — | 3 | 0 |
| RESPONSE_TOO_SOON_FOR_DOF | Refusing your friendship: they have not known you long enough | TOO_SOON_FOR_DOF (16140) | 16636 | — | 2 | 0 |
| RESPONSE_TOO_SOON_NO_PEACE | Refusing peace on the turn you declared war | TOO_SOON_NO_PEACE (15865) | 16414 | — | 1 | 0 |
| RESPONSE_TRADE_ACCEPT_ACCEPTABLE | Accepting your fair offer | TRADE_ACCEPT_ACCEPTABLE (15889) | CvDealAI.cpp:256 | — | 3 | 0 |
| RESPONSE_TRADE_ACCEPT_AI_DEMAND | When you give in to their demand | TRADE_ACCEPT_AI_DEMAND (15894) | CvDealAI.cpp:224 | — | 2 | 0 |
| RESPONSE_TRADE_ACCEPT_GENEROUS | Accepting your generous offer | TRADE_ACCEPT_GENEROUS (15884) | CvDealAI.cpp:249 | — | 3 | 0 |
| RESPONSE_TRADE_ACCEPT_HUMAN_CONCESSIONS | Accepting what you offer to make amends | TRADE_ACCEPT_HUMAN_CONCESSIONS (15899) | engine, as far as is known (trade screen) | — | 2 | 0 |
| RESPONSE_TRADE_AI_MAKES_OFFER | When you ask what would make a deal work: their counter-offer | TRADE_AI_MAKES_OFFER (15919) | engine, as far as is known (trade screen) | — | 3 | 0 |
| RESPONSE_TRADE_CANT_MATCH_OFFER | When you ask what would make a deal work, and they cannot match it | TRADE_CANT_MATCH_OFFER (15928) | engine, as far as is known (trade screen) | — | 4 | 0 |
| RESPONSE_TRADE_DEAL_UNCHANGED | When you ask what would make a deal work, and it already does | TRADE_DEAL_UNCHANGED (15914) | engine, as far as is known (trade screen) | — | 3 | 0 |
| RESPONSE_TRADE_NO_DEAL_POSSIBLE | When you ask what would make a deal work, and nothing would | TRADE_NO_DEAL_POSSIBLE (15924) | engine, as far as is known (trade screen) | — | 2 | 0 |
| RESPONSE_TRADE_REJECT_INSULTING | Turning down an insulting offer | TRADE_REJECT_INSULTING (15909) | CvDealAI.cpp:158 | — | 3 | 0 |
| RESPONSE_TRADE_REJECT_UNACCEPTABLE | Turning down your offer | TRADE_REJECT_UNACCEPTABLE (15904) | CvDealAI.cpp:146 | — | 3 | 0 |
| RESPONSE_WANT_MORE_RENEW_DEAL | Asking for more to renew a deal | WANT_MORE_RENEW_DEAL (15400) | 10835 | — | 2 | 0 |
| RESPONSE_WARMONGER | Warning you about your warmongering | WARMONGER (15564) | 11081 | — | 4 | 0 |
| RESPONSE_WARNED_ABOUT_INTRIGUE | Thanking you for warning them of a plot | WARNED_ABOUT_INTRIGUE (16201) | 17560 | key 1 | 2 | 0 |
| RESPONSE_WAR_DEMAND_REFUSED | Declaring war on you because you refused their demand | WAR_DEMAND_REFUSED (16036) | 16722 | — | 2 | 0 |
| RESPONSE_WE_ATTACKED_MINOR_BAD | When you vow revenge for their attack on that city-state | HUMAN_WE_ATTACKED_MINOR_BAD (15731) | 16849 | — | 1 | 0 |
| RESPONSE_WE_ATTACKED_MINOR_GOOD | When you let their attack on that city-state go | HUMAN_WE_ATTACKED_MINOR_GOOD (15736) | 16834 | — | 4 | 0 |
| RESPONSE_WE_ATTACKED_YOUR_MINOR | Telling you they attacked a city-state you are friends with | WE_ATTACKED_YOUR_MINOR (15454) | 10381 | key 1 | 2 | 0 |
| RESPONSE_WE_BULLIED_MINOR_BAD | When you vow revenge for their bullying of that city-state | HUMAN_WE_BULLIED_MINOR_BAD (15751) | 16912 | — | 2 | 0 |
| RESPONSE_WE_BULLIED_MINOR_GOOD | When you let their bullying of that city-state go | HUMAN_WE_BULLIED_MINOR_GOOD (15756) | 16897 | — | 8 | 0 |
| RESPONSE_WE_BULLIED_YOUR_MINOR | Telling you they bullied a city-state you protect | WE_BULLIED_YOUR_MINOR (15464) | 10404 | key 1 | 4 | 0 |
| RESPONSE_WE_DISLIKE_HUMAN_PROPOSAL | Disliking your proposal | WE_DISLIKED_THEIR_PROPOSAL (16281) | 11256 | key 1 | 2 | 0 |
| RESPONSE_WE_LIKE_HUMAN_PROPOSAL | Liking your proposal | WE_LIKED_THEIR_PROPOSAL (16277) | 11241 | key 1 | 2 | 0 |
| RESPONSE_WORK_AGAINST_SOMEONE | Denouncing you | WORK_AGAINST_SOMEONE (15479) | 10475, 10526 | key 1 | 3 | 0 |
| RESPONSE_WORK_WITH_US | Offering you a declaration of friendship | WORK_WITH_US (15469) | 10417 | — | 4 | 0 |
| RESPONSE_WORK_WITH_US_NO | Refusing your declaration of friendship | WORK_WITH_US_NO (15642) | 16671 | — | 3 | 0 |
| RESPONSE_WORK_WITH_US_YES | Accepting your declaration of friendship | WORK_WITH_US_YES (15637) | 16666 | — | 3 | 0 |
| RESPONSE_ATTACKED_BETRAYED | When you declare war on them, betrayed (never said) | ATTACKED_BETRAYED (15977) | 18008, inside if(false) | — | 1 | 0 |
| RESPONSE_COMPLIMENT | Complimenting you (never said) | COMPLIMENT (15554) | **never sent** | — | 1 | 0 |
| RESPONSE_DOF_AI_WAR_REQUEST | Asking you, as a friend, to declare war on someone (never said) | DOF_AI_WAR_REQUEST (16050) | **never sent** | key 1 | 1 | 0 |
| RESPONSE_DOT_DOT_DOT | Waiting for your offer, silently (never said) | DOT_DOT_DOT (15338) | **never sent** | — | 1 | 0 |
| RESPONSE_DOW_REGRET | Declaring war on you with regret (never said) | DOW_REGRET (16031) | **never sent** | — | 3 | 0 |
| RESPONSE_END_WORK_AGAINST_SOMEONE_DEFAULT | Ending your joint work against someone (never said) | GetEndWorkAgainstSomeoneMessage (18135) | **never sent** | — | 1 | 0 |
| RESPONSE_EXPANSION_SERIOUS_WARNING | Warning you sternly about settling near them (never said) | EXPANSION_SERIOUS_WARNING (15419) | **never sent** | — | 1 | 36 |
| RESPONSE_GREETING_DENOUNCED_AI | Greeting you after you denounced them (never said) | GREETING_DENOUNCED_AI (16115) | **never sent** | — | 2 | 0 |
| RESPONSE_GREETING_DENOUNCED_BY_AI | Greeting you after denouncing you (never said) | GREETING_DENOUNCED_BY_AI (16110) | **never sent** | — | 2 | 0 |
| RESPONSE_GREETING_DENOUNCED_ENEMY_OF_AI | Greeting you after you denounced their enemy (never said) | GREETING_DENOUNCED_AI_ENEMY (16135) | **never sent** | key 1 | 1 | 0 |
| RESPONSE_GREETING_DENOUNCED_FRIEND_OF_AI | Greeting you after you denounced their friend (never said) | GREETING_DENOUNCED_AI_FRIEND (16130) | **never sent** | key 1 | 2 | 0 |
| RESPONSE_GREETING_OUR_DOF_WITH_ENEMY_OF_AI | Greeting you, as friends with their enemy (never said) | GREETING_OUR_DOF_WITH_AI_ENEMY (16120) | **never sent** | key 1 | 1 | 0 |
| RESPONSE_GREETING_OUR_DOF_WITH_FRIEND_OF_AI | Greeting you, as friends with their friend (never said) | GREETING_OUR_DOF_WITH_AI_FRIEND (16125) | **never sent** | key 1 | 1 | 0 |
| RESPONSE_GREETING_RESEARCH_AGREEMENT | Greeting you about a research agreement (never said) | GREETING_RESEARCH_AGREEMENT (15244) | **never sent** | — | 1 | 0 |
| RESPONSE_GREETING_WORKING_AGAINST | Greeting you while you work against someone together (never said) | GREETING_WORKING_AGAINST (15259) | **never sent** | key 1 | 3 | 0 |
| RESPONSE_HUMAN_KILLED_MINOR_BAD | When you destroyed a city-state and offer nothing (never said) | HUMAN_KILLED_MINOR_BAD (15781) | **never sent** | — | 4 | 0 |
| RESPONSE_HUMAN_KILLED_MINOR_GOOD | When you destroyed a city-state and offer amends (never said) | HUMAN_KILLED_MINOR_GOOD (15786) | **never sent** | — | 1 | 0 |
| RESPONSE_HUMAN_SERIOUS_EXPANSION_WARNING_BAD | When you ignore their stern warning about settling (never said) | HUMAN_SERIOUS_EXPANSION_WARNING_BAD (15806) | **never sent** | — | 4 | 0 |
| RESPONSE_HUMAN_SERIOUS_EXPANSION_WARNING_GOOD | When you heed their stern warning about settling (never said) | HUMAN_SERIOUS_EXPANSION_WARNING_GOOD (15811) | **never sent** | — | 1 | 0 |
| RESPONSE_HUMAN_SERIOUS_PLOT_BUYING_WARNING_BAD | When you ignore their stern warning about buying tiles (never said) | HUMAN_SERIOUS_PLOT_BUYING_WARNING_BAD (15826) | **never sent** | — | 4 | 0 |
| RESPONSE_HUMAN_SERIOUS_PLOT_BUYING_WARNING_GOOD | When you heed their stern warning about buying tiles (never said) | HUMAN_SERIOUS_PLOT_BUYING_WARNING_GOOD (15831) | **never sent** | — | 1 | 0 |
| RESPONSE_NOW_ENEMY | Telling you that you are now their enemy (never said) | NOW_ENEMY (15504) | **never sent** | — | 1 | 0 |
| RESPONSE_NOW_UNFORGIVABLE | Telling you they will never forgive you (never said) | NOW_UNFORGIVABLE (15499) | **never sent** | — | 1 | 0 |
| RESPONSE_PEACE_MADE_BY_HUMAN_GRACIOUS | Accepting your peace gladly (never said) | PEACE_MADE_BY_HUMAN_GRACIOUS (15855) | **never sent** | — | 2 | 0 |
| RESPONSE_PLAN_RESEARCH_AGREEMENT | Saying they want a research agreement later (never said) | PLAN_RESEARCH_AGREEMENT (15387) | **never sent** | — | 1 | 0 |
| RESPONSE_PLOT_BUYING_SERIOUS_WARNING | Warning you sternly about buying tiles near them (never said) | PLOT_BUYING_SERIOUS_WARNING (15434) | **never sent** | — | 1 | 0 |
| RESPONSE_SUSPECT_YOU_OF_SPYING | Saying they suspect you of spying (never said) | none (only the game rows) | **never sent** | — | 2 | 0 |
| RESPONSE_WORK_AGAINST_SOMEONE_NO | Refusing to work against someone with you (never said) | WORK_AGAINST_SOMEONE_NO (15652) | **never sent** | — | 3 | 0 |
| RESPONSE_WORK_AGAINST_SOMEONE_YES | Agreeing to work against someone with you (never said) | WORK_AGAINST_SOMEONE_YES (15647) | **never sent** | — | 1 | 0 |
