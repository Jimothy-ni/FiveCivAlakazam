/**
 * What a leader says (Diplomacy_Responses), read in the game's code: docs/reference/game-code/diplomacy-lines.md.
 *
 * How the game picks a line (CvGame::GetDiploResponse, CvGame.cpp 5321-5375): for a situation (a ResponseType the
 * code asks for), it takes every row whose LeaderType is the leader's own Type or GENERIC, and every English text key
 * (Language_en_US.Tag) that matches the row's Response with SQL LIKE (`%` any run of characters, `_` any one
 * character, letters in either case). Each matching key goes into the pool Bias times, and one is picked at random.
 * So a leader's own lines are always mixed with the game's shared (GENERIC) lines for the same situation, and a
 * situation with no line at all leaves the speech box empty (LeaderHeadRoot.lua 94 shows the text as it comes).
 *
 * 5CAM writes one row per line, its Response the line's own text key with no `%`, so a line goes into the pool as often
 * as its Bias says ("How often"; 1 when blank, as on every row the game has). Browser-safe, no React.
 */

import { shortened } from '../format';
import { BASE_CHILD } from './baseRows.generated';
import { baseChildRows } from './baseRows';
import { gameTextKeys, isGameTextKey } from './gameTextKeys';

/** What a situation's numbered gap ({1_…}, {2_…}) is filled with: the game passes these in order. */
const FILL = {
  cityState: 'the city-state’s name',
  otherLeader: 'the other leader’s name',
  otherCiv: 'the other civilization’s name',
  league: 'the World Congress’s name',
  plotter: 'the plotting leader’s name',
  plotterAdjective: 'the plotting civilization’s adjective (such as “Roman”)',
  city: 'the city’s name',
  ownCiv: 'the leader’s own civilization’s name',
} as const;

interface Situation {
  /** The ResponseType the game's code asks for. */
  type: string;
  /** Its group in the picker. */
  group: string;
  /** When the leader says it, in plain words. */
  label: string;
  /** What fills {1_…} and {2_…} in a line, in order (CvDiplomacyAI::GetDiploStringForMessage and its senders). */
  fills?: readonly string[] | undefined;
}

const G = {
  meet: 'Meeting and greeting',
  trade: 'Trade and deals',
  war: 'War and peace',
  warn: 'Warnings',
  friends: 'Friends and denouncing',
  cityStates: 'City-states',
  asks: 'Answers to what you ask',
  remarks: 'Remarks about you',
  spies: 'Spies',
  faith: 'Religion and archaeology',
  congress: 'World Congress',
  ideology: 'Ideology and culture',
} as const;

const s = (type: string, group: string, label: string, fills?: readonly string[]): Situation => ({ type: `RESPONSE_${type}`, group, label, ...(fills ? { fills } : {}) });

/**
 * Every situation the game's code asks for (diplomacy-lines.md, Part 2: a line of CvDiplomacyAI.cpp that is not a
 * comment and not inside `if(false)` sends it), in the order of the game's own list.
 */
export const SITUATIONS: readonly Situation[] = [
  s('FIRST_GREETING', G.meet, 'When you first meet'),
  s('GREETING_POLITE_HELLO', G.meet, 'Greeting you, friendly'),
  s('GREETING_NEUTRAL_HELLO', G.meet, 'Greeting you, neutral'),
  s('GREETING_HOSTILE_HELLO', G.meet, 'Greeting you, hostile'),
  s('GREETING_REPEAT', G.meet, 'Greeting you again soon after'),
  s('GREETING_HOSTILE_REPEAT', G.meet, 'Greeting you again soon after, hostile'),
  s('GREETING_REPEAT_TOO_MUCH', G.meet, 'When you call on them too often'),
  s('GREETING_WORKING_WITH', G.meet, 'Greeting you as a declared friend'),
  s('GREETING_COOP_WAR', G.meet, 'Greeting you while you plan or fight a war together', [FILL.otherLeader]),
  s('GREETING_FRIENDLY_STRONG_MILITARY', G.meet, 'Greeting you, admiring your army'),
  s('GREETING_FRIENDLY_STRONG_ECONOMY', G.meet, 'Greeting you, admiring your wealth'),
  s('GREETING_HUMAN_AT_WAR', G.meet, 'Greeting you while you are at war with someone'),
  s('GREETING_HOSTILE_HUMAN_AT_WAR', G.meet, 'Greeting you while you are at war with someone, hostile'),
  s('GREETING_AGGRESSIVE_MILITARY', G.meet, 'Greeting you, about your army near their border'),
  s('GREETING_HOSTILE_AGGRESSIVE_MILITARY', G.meet, 'Greeting you, about your army near their border, hostile'),
  s('GREETING_AGGRESSIVE_EXPANSION', G.meet, 'Greeting you, about your cities near theirs'),
  s('GREETING_HOSTILE_AGGRESSIVE_EXPANSION', G.meet, 'Greeting you, about your cities near theirs, hostile'),
  s('GREETING_AGGRESSIVE_PLOT_BUYING', G.meet, 'Greeting you, about the tiles you buy near them'),
  s('GREETING_HOSTILE_AGGRESSIVE_PLOT_BUYING', G.meet, 'Greeting you, about the tiles you buy near them, hostile'),
  s('GREETING_HOSTILE_HUMAN_FEW_CITIES', G.meet, 'Greeting you, mocking your few cities'),
  s('GREETING_HOSTILE_HUMAN_SMALL_ARMY', G.meet, 'Greeting you, mocking your small army'),
  s('GREETING_HOSTILE_HUMAN_IS_WARMONGER', G.meet, 'Greeting you, calling you a warmonger'),
  s('GREETING_BROKEN_MILITARY_PROMISE', G.meet, 'Greeting you after you broke a promise about your army'),
  s('GREETING_AT_WAR_HOSTILE', G.meet, 'Greeting you at war with them'),
  s('GREETING_AT_WAR_WANTS_PEACE', G.meet, 'Greeting you at war with them, wanting peace'),
  s('GREETING_WILL_ACCEPT_SURRENDER', G.meet, 'Greeting you at war with them, ready to take your surrender'),
  s('GREETING_DESTRUCTION_LOOMS', G.meet, 'Greeting you while you are crushing them in a war'),
  s('DEFEATED', G.meet, 'When you defeat them'),

  s('LETS_HEAR_IT', G.trade, 'When you press Discuss: asking what you want to say'),
  s('REQUEST', G.trade, 'Asking you for a gift'),
  s('THANKFUL', G.trade, 'Thanking you for giving what they asked'),
  s('DEMAND', G.trade, 'Demanding something from you'),
  s('TRADE_ACCEPT_AI_DEMAND', G.trade, 'When you give in to their demand'),
  s('LUXURY_TRADE', G.trade, 'Offering to trade luxuries'),
  s('EMBASSY_EXCHANGE', G.trade, 'Offering to swap embassies'),
  s('EMBASSY_OFFER', G.trade, 'Asking to open an embassy with you'),
  s('OPEN_BORDERS_EXCHANGE', G.trade, 'Offering to swap open borders'),
  s('OPEN_BORDERS_OFFER', G.trade, 'Asking you for open borders'),
  s('RESEARCH_AGREEMENT_OFFER', G.trade, 'Offering a research agreement'),
  s('RENEW_DEAL', G.trade, 'Offering to renew a deal'),
  s('WANT_MORE_RENEW_DEAL', G.trade, 'Asking for more to renew a deal'),
  s('TRADE_ACCEPT_GENEROUS', G.trade, 'Accepting your generous offer'),
  s('TRADE_ACCEPT_ACCEPTABLE', G.trade, 'Accepting your fair offer'),
  s('TRADE_REJECT_UNACCEPTABLE', G.trade, 'Turning down your offer'),
  s('TRADE_REJECT_INSULTING', G.trade, 'Turning down an insulting offer'),
  s('REPEAT_TRADE', G.trade, 'When you offer a turned-down deal again'),
  s('REPEAT_TRADE_TOO_MUCH', G.trade, 'When you keep offering a turned-down deal'),
  // Asked, as far as is known, by the game's own trade screen (the engine, outside the code read): see ENGINE_ASKS.
  s('TRADE_DEAL_UNCHANGED', G.trade, 'When you ask what would make a deal work, and it already does'),
  s('TRADE_AI_MAKES_OFFER', G.trade, 'When you ask what would make a deal work: their counter-offer'),
  s('TRADE_CANT_MATCH_OFFER', G.trade, 'When you ask what would make a deal work, and they cannot match it'),
  s('TRADE_NO_DEAL_POSSIBLE', G.trade, 'When you ask what would make a deal work, and nothing would'),
  s('TRADE_ACCEPT_HUMAN_CONCESSIONS', G.trade, 'Accepting what you offer to make amends'),

  s('DOW_GENERIC', G.war, 'Declaring war on you'),
  s('DOW_LAND', G.war, 'Declaring war on you over land'),
  s('DOW_WORLD_CONQUEST', G.war, 'Declaring war on you to conquer the world'),
  s('DOW_OPPORTUNITY', G.war, 'Declaring war on you because you are weak'),
  s('DOW_DESPERATE', G.war, 'Declaring war on you out of desperation'),
  s('DOW_BETRAYAL', G.war, 'Declaring war on you after seeming friendly'),
  s('DOW_WEAK_BETRAYAL', G.war, 'Declaring war on you after seeming friendly, though you are stronger'),
  s('WAR_DEMAND_REFUSED', G.war, 'Declaring war on you because you refused their demand'),
  s('SO_BE_IT', G.war, 'When you refuse their demand and they let it go'),
  s('ATTACKED_HOSTILE', G.war, 'When you declare war on them'),
  s('ATTACKED_STRONG_HOSTILE', G.war, 'When you declare war on them, though they are stronger'),
  s('ATTACKED_WEAK_HOSTILE', G.war, 'When you declare war on them, though they are weaker'),
  s('ATTACKED_EXCITED', G.war, 'When you declare war on them while they seek to conquer the world'),
  s('ATTACKED_STRONG_EXCITED', G.war, 'When you declare war on them while they seek to conquer the world and are stronger'),
  s('ATTACKED_WEAK_EXCITED', G.war, 'When you declare war on them while they seek to conquer the world and are weaker'),
  s('ATTACKED_SAD', G.war, 'When you declare war on them though they were your friend'),
  s('ATTACKED_MILITARY_PROMISE_BROKEN', G.war, 'When you declare war on them after promising not to'),
  s('PEACE_OFFER', G.war, 'Offering you peace'),
  s('PEACE_WHAT_WILL_HUMAN_OFFER', G.war, 'When you ask for peace: asking what you offer'),
  s('NO_PEACE', G.war, 'Refusing your request for peace'),
  s('TOO_SOON_NO_PEACE', G.war, 'Refusing peace on the turn the war began'),

  s('AGGRESSIVE_MILITARY_WARNING', G.warn, 'Warning you about your army near their border'),
  s('HOSTILE_AGGRESSIVE_MILITARY_WARNING', G.warn, 'Warning you about your army near their border, hostile'),
  s('AGGRESSIVE_MILITARY_WARNING_GOOD', G.warn, 'When you answer the army warning peacefully'),
  s('AGGRESSIVE_MILITARY_WARNING_BAD', G.warn, 'When you answer the army warning with a threat'),
  s('HOSTILE_AGGRESSIVE_MILITARY_WARNING_GOOD', G.warn, 'When you answer the army warning peacefully, hostile'),
  s('HOSTILE_AGGRESSIVE_MILITARY_WARNING_BAD', G.warn, 'When you answer the army warning with a threat, hostile'),
  s('EXPANSION_WARNING', G.warn, 'Warning you about settling near them'),
  s('HUMAN_EXPANSION_WARNING_GOOD', G.warn, 'When you promise not to settle near them'),
  s('HUMAN_EXPANSION_WARNING_BAD', G.warn, 'When you refuse to stop settling near them'),
  s('EXPANSION_BROKEN_PROMISE', G.warn, 'When you break your promise not to settle near them'),
  s('PLOT_BUYING_WARNING', G.warn, 'Warning you about buying tiles near them'),
  s('HUMAN_PLOT_BUYING_WARNING_GOOD', G.warn, 'When you promise not to buy tiles near them'),
  s('HUMAN_PLOT_BUYING_WARNING_BAD', G.warn, 'When you refuse to stop buying tiles near them'),
  s('PLOT_BUYING_BROKEN_PROMISE', G.warn, 'When you break your promise not to buy tiles near them'),
  s('WARMONGER', G.warn, 'Warning you about your warmongering'),
  s('MINOR_CIV_COMPETITION', G.warn, 'Warning you away from a city-state they want', [FILL.cityState]),

  s('WORK_WITH_US', G.friends, 'Offering you a declaration of friendship'),
  s('TOO_SOON_FOR_DOF', G.friends, 'Refusing your friendship: they have not known you long enough'),
  s('END_WORK_WITH_US_DEFAULT', G.friends, 'Ending your friendship'),
  s('END_WORK_WITH_US_LAND', G.friends, 'Ending your friendship over land'),
  s('END_WORK_WITH_US_MINORS', G.friends, 'Ending your friendship over city-states'),
  s('END_WORK_WITH_US_VICTORY', G.friends, 'Ending your friendship over your race to win'),
  s('END_WORK_WITH_US_WARMONGER', G.friends, 'Ending your friendship over your warmongering'),
  s('END_WORK_WITH_US_WONDERS', G.friends, 'Ending your friendship over wonders'),
  s('WORK_AGAINST_SOMEONE', G.friends, 'Denouncing you'),
  s('AI_DOF_BACKSTAB', G.friends, 'Denouncing you after being your friend'),
  s('RESPONSE_TO_BEING_DENOUNCED', G.friends, 'When you denounce them'),
  s('DOF_NOT_HONORED', G.friends, 'When you, their friend, do not do what they asked'),
  s('DOF_AI_DENOUNCE_REQUEST', G.friends, 'Asking you, as a friend, to denounce someone', [FILL.otherCiv]),
  s('COOP_WAR_REQUEST', G.friends, 'Asking you to join a war', [FILL.otherLeader]),
  s('COOP_WAR_TIME', G.friends, 'Saying it is time for the war you planned together', [FILL.otherLeader]),
  s('HUMAN_DOFED_FRIEND', G.friends, 'When you befriend their friend', [FILL.otherCiv]),
  s('HUMAN_DOFED_ENEMY', G.friends, 'When you befriend their enemy', [FILL.otherCiv]),
  s('HUMAN_DENOUNCED_FRIEND', G.friends, 'When you denounce their friend', [FILL.otherCiv]),
  s('HUMAN_DENOUNCED_ENEMY', G.friends, 'When you denounce their enemy', [FILL.otherCiv]),
  s('HUMAN_DOF_SO_AI_DOF', G.friends, 'Befriending someone because you did', [FILL.otherCiv]),
  s('HUMAN_DENOUNCE_SO_AI_DENOUNCE', G.friends, 'Denouncing someone because you did', [FILL.otherCiv]),
  s('HUMAN_DOF_SO_AI_DENOUNCE', G.friends, 'Denouncing someone because you befriended them', [FILL.otherCiv]),
  s('HUMAN_DENOUNCE_SO_AI_DOF', G.friends, 'Befriending someone because you denounced them', [FILL.otherCiv]),

  s('WE_ATTACKED_YOUR_MINOR', G.cityStates, 'Telling you they attacked a city-state you protect', [FILL.cityState]),
  s('HOSTILE_WE_ATTACKED_YOUR_MINOR', G.cityStates, 'Telling you they attacked a city-state you protect, hostile', [FILL.cityState]),
  s('WE_ATTACKED_MINOR_GOOD', G.cityStates, 'When you let their attack on that city-state go'),
  s('WE_ATTACKED_MINOR_BAD', G.cityStates, 'When you vow revenge for their attack on that city-state'),
  s('HOSTILE_WE_ATTACKED_MINOR_GOOD', G.cityStates, 'When you let their attack on that city-state go, hostile'),
  s('HOSTILE_WE_ATTACKED_MINOR_BAD', G.cityStates, 'When you vow revenge for their attack on that city-state, hostile'),
  s('WE_BULLIED_YOUR_MINOR', G.cityStates, 'Telling you they bullied a city-state you protect', [FILL.cityState]),
  s('HOSTILE_WE_BULLIED_YOUR_MINOR', G.cityStates, 'Telling you they bullied a city-state you protect, hostile', [FILL.cityState]),
  s('WE_BULLIED_MINOR_GOOD', G.cityStates, 'When you let their bullying of that city-state go'),
  s('WE_BULLIED_MINOR_BAD', G.cityStates, 'When you vow revenge for their bullying of that city-state'),
  s('HOSTILE_WE_BULLIED_MINOR_GOOD', G.cityStates, 'When you let their bullying of that city-state go, hostile'),
  s('HOSTILE_WE_BULLIED_MINOR_BAD', G.cityStates, 'When you vow revenge for their bullying of that city-state, hostile'),
  s('ATTACKED_PROTECTED_CITY_STATE', G.cityStates, 'Warning you for attacking a city-state they protect', [FILL.cityState]),
  s('HUMAN_ATTACKED_MINOR_GOOD', G.cityStates, 'When you agree to stop attacking that city-state'),
  s('HUMAN_ATTACKED_MINOR_BAD', G.cityStates, 'When you refuse to stop attacking that city-state'),
  s('BULLIED_PROTECTED_CITY_STATE', G.cityStates, 'Warning you for bullying a city-state they protect', [FILL.cityState]),
  s('HUMAN_BULLIED_MINOR_GOOD', G.cityStates, 'When you agree to stop bullying that city-state'),
  s('HUMAN_BULLIED_MINOR_BAD', G.cityStates, 'When you refuse to stop bullying that city-state'),
  s('KILLED_PROTECTED_CITY_STATE', G.cityStates, 'When you destroy a city-state they protect', [FILL.cityState]),
  s('DECLARATION_PROTECT_CITY_STATE', G.cityStates, 'Telling the world they now protect a city-state', [FILL.cityState, FILL.ownCiv]),
  s('DECLARATION_ABANDON_CITY_STATE', G.cityStates, 'Telling the world they no longer protect a city-state', [FILL.cityState, FILL.ownCiv]),

  s('REPEAT_NO', G.asks, 'Still saying no to something you asked before'),
  s('DONT_SETTLE_YES', G.asks, 'Agreeing not to settle near you'),
  s('DONT_SETTLE_NO', G.asks, 'Refusing to stop settling near you'),
  s('WORK_WITH_US_YES', G.asks, 'Accepting your declaration of friendship'),
  s('WORK_WITH_US_NO', G.asks, 'Refusing your declaration of friendship'),
  s('COOP_WAR_YES', G.asks, 'Agreeing to join your war'),
  s('COOP_WAR_SOON', G.asks, 'Agreeing to join your war in a few turns'),
  s('COOP_WAR_NO', G.asks, 'Refusing to join your war'),
  s('HUMAN_DEMAND_YES', G.asks, 'Giving in to your demand'),
  s('HUMAN_DEMAND_REFUSE_WEAK', G.asks, 'Refusing your demand: you are not strong or close enough'),
  s('HUMAN_DEMAND_REFUSE_HOSTILE', G.asks, 'Refusing your demand, hostile'),
  s('HUMAN_DEMAND_REFUSE_TOO_MUCH', G.asks, 'Refusing your demand: you ask too much'),
  s('HUMAN_DEMAND_REFUSE_TOO_SOON', G.asks, 'Refusing your demand: you asked too recently'),

  s('BOOT_KISSING', G.remarks, 'Flattering you out of fear'),
  s('PLEASED', G.remarks, 'Saying they are pleased with you'),
  s('DISAPPOINTED', G.remarks, 'Saying they are disappointed in you'),
  s('INSULT_GENERIC', G.remarks, 'Insulting you'),
  s('INSULT_MILITARY', G.remarks, 'Insulting your army'),
  s('INSULT_NUKE', G.remarks, 'Insulting you for having no nuclear weapons'),
  s('INSULT_BULLY', G.remarks, 'Insulting you for attacking city-states'),
  s('INSULT_UNHAPPINESS', G.remarks, 'Insulting you over your unhappy people'),
  s('INSULT_CITIES', G.remarks, 'Insulting you over your few cities'),
  s('INSULT_POPULATION', G.remarks, 'Insulting you over your small population'),
  s('INSULT_CULTURE', G.remarks, 'Insulting your culture'),
  s('RETURNED_CIVILIAN', G.remarks, 'Thanking you for returning a captured worker or settler'),
  s('CULTURE_BOMBED', G.remarks, 'When you take their tiles with a Great General’s citadel'),

  s('CAUGHT_YOUR_SPY', G.spies, 'When they catch your spy'),
  s('KILLED_YOUR_SPY', G.spies, 'When they kill your spy'),
  s('HUMAN_CAUGHT_YOUR_SPY_GOOD', G.spies, 'When you agree to stop spying on them'),
  s('HUMAN_CAUGHT_YOUR_SPY_BAD', G.spies, 'When you refuse to stop spying on them'),
  s('CONFRONT_YOU_KILLED_MY_SPY', G.spies, 'When you confront them about their spy'),
  s('KILLED_MY_SPY', G.spies, 'When you kill their spy'),
  s('HUMAN_KILLED_MY_SPY_FORGIVEN', G.spies, 'When you forgive their spy'),
  s('HUMAN_KILLED_MY_SPY_UNFORGIVEN', G.spies, 'When you do not forgive their spy'),
  s('STOP_SPYING_YES', G.spies, 'Agreeing to stop spying on you'),
  s('STOP_SPYING_NO', G.spies, 'Refusing to stop spying on you'),
  s('SHARE_INTRIGUE_DECEPTION', G.spies, 'Warning you that someone is plotting against you', [FILL.plotter]),
  s('SHARE_INTRIGUE_ARMY_SNEAK_ATTACK_KNOWN_CITY', G.spies, 'Warning you of a sneak attack by land on one of your cities', [FILL.plotter, FILL.city]),
  s('SHARE_INTRIGUE_ARMY_SNEAK_ATTACK_UNKNOWN_CITY', G.spies, 'Warning you of a sneak attack by land', [FILL.plotter]),
  s('SHARE_INTRIGUE_AMPHIBIOUS_SNEAK_ATTACK_KNOWN_CITY', G.spies, 'Warning you of a sneak attack by sea on one of your cities', [FILL.plotter, FILL.city]),
  s('SHARE_INTRIGUE_AMPHIBIOUS_SNEAK_ATTACK_UNKNOWN_CITY', G.spies, 'Warning you of a sneak attack by sea', [FILL.plotter]),
  s('WARNED_ABOUT_INTRIGUE', G.spies, 'Thanking you for warning them of a plot', [FILL.plotterAdjective]),

  s('STOP_CONVERSIONS', G.faith, 'Asking you to stop spreading your religion to them'),
  s('HUMAN_STOP_CONVERSIONS_GOOD', G.faith, 'When you agree to stop spreading your religion to them'),
  s('HUMAN_STOP_CONVERSIONS_BAD', G.faith, 'When you refuse to stop spreading your religion to them'),
  s('HUMAN_STOP_CONVERSIONS_AGREE', G.faith, 'Agreeing to stop spreading their religion to you'),
  s('HUMAN_STOP_CONVERSIONS_DISAGREE', G.faith, 'Refusing to stop spreading their religion to you'),
  s('STOP_DIGGING', G.faith, 'Asking you to stop digging up artifacts in their land'),
  s('HUMAN_STOP_DIGGING_GOOD', G.faith, 'When you agree to stop digging in their land'),
  s('HUMAN_STOP_DIGGING_BAD', G.faith, 'When you refuse to stop digging in their land'),
  s('STOP_DIGGING_AGREE', G.faith, 'Agreeing to stop digging in your land'),
  s('STOP_DIGGING_DISAGREE', G.faith, 'Refusing to stop digging in your land'),

  s('WE_LIKE_HUMAN_PROPOSAL', G.congress, 'Liking your proposal', [FILL.league]),
  s('WE_DISLIKE_HUMAN_PROPOSAL', G.congress, 'Disliking your proposal', [FILL.league]),
  s('HUMAN_SUPPORTED_OUR_PROPOSAL', G.congress, 'Thanking you for backing their proposal', [FILL.league]),
  s('HUMAN_FOILED_OUR_PROPOSAL', G.congress, 'When you vote down their proposal', [FILL.league]),
  s('HUMAN_SUPPORTED_OUR_HOSTING', G.congress, 'Thanking you for voting them host', [FILL.league]),

  s('SAME_POLICIES_FREEDOM', G.ideology, 'Welcoming you to Freedom, their ideology'),
  s('SAME_POLICIES_ORDER', G.ideology, 'Welcoming you to Order, their ideology'),
  s('SAME_POLICIES_AUTOCRACY', G.ideology, 'Welcoming you to Autocracy, their ideology'),
  s('SWITCHED_TO_FREEDOM', G.ideology, 'When you switch to Freedom, their ideology'),
  s('SWITCHED_TO_ORDER', G.ideology, 'When you switch to Order, their ideology'),
  s('SWITCHED_TO_AUTOCRACY', G.ideology, 'When you switch to Autocracy, their ideology'),
  s('CIVIL_RESISTANCE_ON_AI_BY_FREEDOM', G.ideology, 'Complaining that your Freedom unsettles their people'),
  s('CIVIL_RESISTANCE_ON_AI_BY_ORDER', G.ideology, 'Complaining that your Order unsettles their people'),
  s('CIVIL_RESISTANCE_ON_AI_BY_AUTOCRACY', G.ideology, 'Complaining that your Autocracy unsettles their people'),
  s('CIVIL_RESISTANCE_ON_HUMAN_BY_FREEDOM', G.ideology, 'Telling you their Freedom unsettles your people'),
  s('CIVIL_RESISTANCE_ON_HUMAN_BY_ORDER', G.ideology, 'Telling you their Order unsettles your people'),
  s('CIVIL_RESISTANCE_ON_HUMAN_BY_AUTOCRACY', G.ideology, 'Telling you their Autocracy unsettles your people'),
  s('INFLUENTIAL_ON_AI', G.ideology, 'When your culture becomes influential over them'),
  s('INFLUENTIAL_ON_HUMAN', G.ideology, 'When their culture becomes influential over you'),
];

/**
 * Situations no line of the DLL sends, but the game's own trade screen very likely asks for through the engine, which
 * is outside the code read (diplomacy-lines.md, Part 2): the DLL hands the engine "the deal was good already" and
 * "cannot match" (CvDllDealAI::DoEqualizeDealWithHuman, CvDllDealAI.cpp 115) for the screen's "What would make this
 * deal work?" (TradeLogic.lua 886), and the screen has a state for amends (DIPLO_UI_STATE_TRADE_HUMAN_OFFERS_CONCESSIONS,
 * TradeLogic.lua 87). Offered, with a note that this was not tried in a game (game test G46).
 */
export const ENGINE_ASKS: readonly string[] = [
  'RESPONSE_TRADE_DEAL_UNCHANGED',
  'RESPONSE_TRADE_AI_MAKES_OFFER',
  'RESPONSE_TRADE_CANT_MATCH_OFFER',
  'RESPONSE_TRADE_NO_DEAL_POSSIBLE',
  'RESPONSE_TRADE_ACCEPT_HUMAN_CONCESSIONS',
];

/**
 * Situations the game has rows or a case for that nothing asks for: no line of the DLL sends them (or only inside
 * `if(false)` or a comment), and no screen of the game asks for them (their handlers are commented out, or there is no screen for
 * them). The engine, which could not be read, is not ruled out, but nothing points to it, unlike the trade five
 * ({@link ENGINE_ASKS}): `DOT_DOT_DOT` is a second "what is your offer" the DLL never picks (it sends LETS_HEAR_IT),
 * `DOW_REGRET` is a declaration of war, which only the DLL's GetWarMessage words and which never returns it, and
 * `PEACE_MADE_BY_HUMAN_GRACIOUS` is in the code's own "Peace messages - DEPRECATED???" group, whose request for peace the
 * DLL answers itself (diplomacy-lines.md, Part 2). (diplomacy-lines.md, Part 2): a line
 * written for one is never said. Kept with words so a hand-made row says what it is, never its code.
 */
export const NEVER_SAID: readonly Situation[] = [
  s('GREETING_RESEARCH_AGREEMENT', G.meet, 'Greeting you about a research agreement'),
  s('GREETING_WORKING_AGAINST', G.meet, 'Greeting you while you work against someone together'),
  s('GREETING_DENOUNCED_BY_AI', G.meet, 'Greeting you after denouncing you'),
  s('GREETING_DENOUNCED_AI', G.meet, 'Greeting you after you denounced them'),
  s('GREETING_OUR_DOF_WITH_ENEMY_OF_AI', G.meet, 'Greeting you, as friends with their enemy'),
  s('GREETING_OUR_DOF_WITH_FRIEND_OF_AI', G.meet, 'Greeting you, as friends with their friend'),
  s('GREETING_DENOUNCED_FRIEND_OF_AI', G.meet, 'Greeting you after you denounced their friend'),
  s('GREETING_DENOUNCED_ENEMY_OF_AI', G.meet, 'Greeting you after you denounced their enemy'),
  s('DOT_DOT_DOT', G.trade, 'Waiting for your offer, silently'),
  s('DOW_REGRET', G.war, 'Declaring war on you with regret'),
  s('ATTACKED_BETRAYED', G.war, 'When you declare war on them, betrayed'),
  s('PEACE_MADE_BY_HUMAN_GRACIOUS', G.war, 'Accepting your peace gladly'),
  s('DOF_AI_WAR_REQUEST', G.friends, 'Asking you, as a friend, to declare war on someone'),
  s('END_WORK_AGAINST_SOMEONE_DEFAULT', G.friends, 'Ending your joint work against someone'),
  s('WORK_AGAINST_SOMEONE_YES', G.asks, 'Agreeing to work against someone with you'),
  s('WORK_AGAINST_SOMEONE_NO', G.asks, 'Refusing to work against someone with you'),
  s('HUMAN_KILLED_MINOR_GOOD', G.cityStates, 'When you destroy a city-state and offer amends'),
  s('HUMAN_KILLED_MINOR_BAD', G.cityStates, 'When you destroy a city-state and offer nothing'),
  s('HUMAN_SERIOUS_EXPANSION_WARNING_GOOD', G.warn, 'When you heed their stern warning about settling'),
  s('HUMAN_SERIOUS_EXPANSION_WARNING_BAD', G.warn, 'When you ignore their stern warning about settling'),
  s('HUMAN_SERIOUS_PLOT_BUYING_WARNING_GOOD', G.warn, 'When you heed their stern warning about buying tiles'),
  s('HUMAN_SERIOUS_PLOT_BUYING_WARNING_BAD', G.warn, 'When you ignore their stern warning about buying tiles'),
  s('SUSPECT_YOU_OF_SPYING', G.spies, 'Saying they suspect you of spying'),
  // The game's code has their words ready, but every line that would choose one is a comment or missing.
  s('PLAN_RESEARCH_AGREEMENT', G.trade, 'Saying they want a research agreement later'),
  s('NOW_ENEMY', G.war, 'Telling you that you are now their enemy'),
  s('NOW_UNFORGIVABLE', G.war, 'Telling you they will never forgive you'),
  s('EXPANSION_SERIOUS_WARNING', G.warn, 'Warning you sternly about settling near them'),
  s('PLOT_BUYING_SERIOUS_WARNING', G.warn, 'Warning you sternly about buying tiles near them'),
  s('COMPLIMENT', G.remarks, 'Complimenting you'),
];

const BY_TYPE = new Map([...SITUATIONS, ...NEVER_SAID].map((x) => [x.type, x]));

/** A situation by its ResponseType (said or never said), or undefined for one the game does not have. */
export function situation(type: string): Situation | undefined {
  return BY_TYPE.get(type);
}

/** The picker's groups: every situation the game's code asks for, in its group. */
export function situationGroups(list: readonly Situation[] = SITUATIONS): { label: string; options: { value: string; label: string }[] }[] {
  const groups = new Map<string, { value: string; label: string }[]>();
  for (const x of list) {
    if (!groups.has(x.group)) groups.set(x.group, []);
    groups.get(x.group)!.push({ value: x.type, label: x.label });
  }
  return [...groups].map(([label, options]) => ({ label, options }));
}

/**
 * SQL LIKE as SQLite runs it for the game's query: `%` any run of characters, `_` any one character, ASCII letters in
 * either case, every other character itself (the query has no ESCAPE).
 */
export function likeMatches(pattern: string, text: string): boolean {
  return likeRegex(pattern).test(text);
}

/** Compiled patterns of the game's rows (a fixed set of 649); a key of this mod's is compiled each time, never kept. */
const regexCache = new Map<string, RegExp>();
function likeRegex(pattern: string): RegExp {
  const cached = regexCache.get(pattern);
  if (cached) return cached;
  const body = [...pattern].map((c) => (c === '%' ? '[\\s\\S]*' : c === '_' ? '[\\s\\S]' : c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'))).join('');
  const rx = new RegExp(`^${body}$`, 'i');
  if (pattern.endsWith('%')) regexCache.set(pattern, rx);
  return rx;
}

const linesCache = new Map<string, number>();
/** How many of the game's English text keys a Response matches: the lines a game row gives (kept for a game row's pattern). */
export function gameLinesOf(pattern: string): number {
  const cached = linesCache.get(pattern);
  if (cached !== undefined) return cached;
  if (!pattern.includes('%')) return isGameTextKey(pattern) ? 1 : 0;
  let n = 0;
  const rx = likeRegex(pattern);
  for (const key of gameTextKeys()) if (rx.test(key)) n++;
  linesCache.set(pattern, n);
  return n;
}

/**
 * The game's shared (GENERIC) lines for a situation, which any leader says there besides its own: how many there are
 * (`lines`, distinct keys) and how many places they take in the pool (`weight`, each matching key once per row and
 * Bias). The two differ because 41 shared rows are in the game's database twice (Brave New World's XML inserts again
 * rows Gods & Kings' had inserted), so in 39 situations each shared line comes up twice as often as a line of the
 * leader's own (diplomacy-lines.md, Part 1).
 */
export function sharedLineStats(type: string): { lines: number; weight: number } {
  const keys = new Set<string>();
  let weight = 0;
  for (const r of baseChildRows('Diplomacy_Responses', 'GENERIC')) {
    if (r.ResponseType !== type) continue;
    const pattern = String(r.Response ?? '');
    const n = gameLinesOf(pattern);
    weight += n * Number(r.Bias ?? 1);
    if (n > 0) for (const k of gameKeysMatching(pattern)) keys.add(k);
  }
  return { lines: keys.size, weight };
}

/** The pool weight of the game's shared lines for a situation (see {@link sharedLineStats}). */
export function sharedLines(type: string): number {
  return sharedLineStats(type).weight;
}

const matchCache = new Map<string, readonly string[]>();
/** The game's English keys a game row's pattern matches (kept per pattern). */
function gameKeysMatching(pattern: string): readonly string[] {
  let keys = matchCache.get(pattern);
  if (!keys) {
    const rx = likeRegex(pattern);
    keys = [...gameTextKeys()].filter((k) => rx.test(k));
    if (pattern.endsWith('%')) matchCache.set(pattern, keys);
  }
  return keys;
}

/** Situations the game asks for that have no shared line, worked out from the game's rows and text (slow: a test's). */
export function silentWhenEmpty(): Situation[] {
  return SITUATIONS.filter((x) => sharedLines(x.type) === 0);
}

/**
 * The situations with no shared line, so a leader with no line of its own there says nothing (an empty speech box):
 * the first meeting and its defeat. Written out so no screen works it out from 24,000 keys; tests/diplomacy.test.ts
 * checks it against {@link silentWhenEmpty}.
 */
export const SILENT_WHEN_EMPTY: readonly string[] = ['RESPONSE_FIRST_GREETING', 'RESPONSE_DEFEATED'];

/** Every Response of the game's rows (each leader's and the shared ones), with whose row it is. */
export function gameResponses(): { leader: string; type: string; response: string }[] {
  const t = BASE_CHILD.Diplomacy_Responses;
  if (!t) return [];
  return Object.keys(t.rows).flatMap((leader) =>
    baseChildRows('Diplomacy_Responses', leader).map((r) => ({ leader, type: String(r.ResponseType ?? ''), response: String(r.Response ?? '') }))
  );
}

/**
 * Whether a value of Response is a game row's, not words of this mod: every Response the game has is a text key ending
 * in `%` (all 649 rows of docs/reference/civ5db/Diplomacy_Responses.csv), and an earlier change of this mod writes a key.
 */
export function isGameResponse(value: string): boolean {
  // Only a Response one of the game's rows holds, or a key the game has: a key typed half-way ("TXT_KEY_A") or a
  // pattern of one's own ("TXT_KEY_L%") is words, which validation refuses (looksLikeKey), so no box is taken away.
  return (gameResponseSet ??= new Set(gameResponses().map((r) => r.response))).has(value) || isGameTextKey(value);
}
let gameResponseSet: Set<string> | undefined;

/** Words that look like a text key or a pattern of keys (TXT_KEY_…, TXT_KEY_…%), not words a leader says. */
export function looksLikeKey(words: string): boolean {
  return /^\s*TXT_KEY_[A-Za-z0-9_%]*\s*$/i.test(words);
}

/** The numbered gaps a line holds ({1_Name}, {@2_Name}), by number. */
function lineGaps(words: string): number[] {
  return [...new Set([...words.matchAll(/\{@?(\d+)_[^}]*\}/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
}

/** Why a line's gaps do not fit its situation (the game fills only what it passes), or undefined. */
export function gapProblem(type: string, words: string): string | undefined {
  const fills = situation(type)?.fills ?? [];
  const extra = lineGaps(words).filter((n) => n > fills.length);
  if (extra.length === 0) return undefined;
  const gaps = extra.map((n) => `{${n}_Name}`).join(' and ');
  // What the game shows for a gap it is given nothing for was not tried in a game (game test G43): never a name.
  if (fills.length === 0) return `${gaps}: the game puts no name into the lines of this situation. Remove ${extra.length === 1 ? 'it' : 'them'}.`;
  return `${gaps}: the game fills only ${fills.map((f, i) => `{${i + 1}_Name} with ${f}`).join(' and ')} here, so no name goes in the rest. Remove ${extra.length === 1 ? 'it' : 'them'}.`;
}

/** A line's words for a list or the preview: the game's markup ([NEWLINE], [COLOR_…]) left out, cut after 60 characters. */
export function lineWords(words: string): string {
  const w = words.replace(/\[[A-Z_]+[^\]]*\]|\{TXT_KEY_[A-Z0-9_]+\}/g, ' ').trim().replace(/\s+/g, ' ');
  if (!w) return words.trim() ? '(game markup only)' : '(only spaces)';
  return `“${shortened(w, 60)}”`;
}

/**
 * The English words of a game leader's row (its Response pattern), from the game's own text read from the user's
 * install (src/core/schema/leaderDialog.ts; never shipped with 5CAM); none without them, for a shared row, or for
 * words of this mod.
 */
export function gameRowWords(response: string, lines: Readonly<Record<string, readonly string[]>> | undefined): readonly string[] {
  return lines?.[response] ?? [];
}

/** One row of the list in words: a line of this mod quoted, a game row by how many lines it gives. */
export function describeLine(situationWords: string, response: string): string {
  if (!isGameResponse(response)) return `${situationWords}: ${lineWords(response)}`;
  const n = gameLinesOf(response);
  return n === 0 ? `${situationWords}: the game’s own entry, with no words in the game (it adds nothing)` : `${situationWords}: the game’s own ${n === 1 ? 'line' : `${n} lines`}`;
}

/**
 * A note under a situation's heading: what the game fills its gaps with, and what is said besides its lines: the
 * lines a game leader keeps there (a change), the game's shared lines, or nothing for a situation that has none. A
 * situation only the game's trade screen asks for says so.
 */
export function situationNote(type: string, kept: readonly { ResponseType?: unknown; Response?: unknown }[] = []): string | undefined {
  const x = situation(type);
  if (!x) return undefined;
  const out: string[] = [];
  if (x.fills?.length) {
    out.push(`The game fills ${x.fills.map((f, i) => `{${i + 1}_Name} with ${f}`).join(' and ')}. Type {1_Name} in your line where that should stand.`);
  }
  if (ENGINE_ASKS.includes(type)) out.push('The game’s trade screen asks for this, as far as is known. Not tried in a game yet.');
  const own = kept.filter((r) => r.ResponseType === type).reduce((n, r) => n + gameLinesOf(String(r.Response ?? '')), 0);
  if (own > 0) out.push(`The leader’s own ${own === 1 ? 'line' : `${own} lines`} in the game, listed above, ${own === 1 ? 'stays unless you remove it' : 'stay unless you remove them'}.`);
  const shared = SILENT_WHEN_EMPTY.includes(type) ? { lines: 0, weight: 0 } : sharedLineStats(type);
  if (shared.lines > 0) {
    const twice = shared.weight === 2 * shared.lines ? (shared.lines === 1 ? ', twice as often as a line of your own (the game holds it twice)' : ', each twice as often as a line of your own (the game holds them twice)') : shared.weight > shared.lines ? ', some twice as often as a line of your own (the game holds them twice)' : '';
    out.push(`The game mixes in its ${shared.lines === 1 ? 'one shared line' : `${shared.lines} shared lines`} for this, which every leader says${twice}.`);
  } else if (own === 0) out.push('The game has no shared line for this: with no line here, the leader says nothing.');
  return out.join(' ');
}

// ---------------------------------------------------------------- fast loose matching (the clash check)

/**
 * The positions that index a key or a pattern: characters 8-13 and 15-18, after "TXT_KEY_" (most of the game's keys
 * and patterns are TXT_KEY_<WORD>_<NAME>…, so this is "LEADER" and the leader's name). A pattern whose characters there
 * hold a `_` (any character) cannot be indexed by them and is checked against a wider bucket.
 */
const fine = (u: string): string => u.slice(8, 14) + u.slice(15, 19);
const coarse = (u: string): string => u.slice(8, 12);
const indexable = (part: string, length: number) => part.length === length && !part.includes('_') && !part.includes('%');

/** Whether `key` fits `literal` where `_` in the literal is any one character (both upper-cased), over the literal's length. */
function fitsAt(literal: string, key: string): boolean {
  for (let i = 0; i < literal.length; i++) {
    const c = literal.charCodeAt(i);
    if (c !== 95 /* _ */ && c !== key.charCodeAt(i)) return false;
  }
  return true;
}

/**
 * An index of keys for "which key does this %-free pattern match" (a key of this mod's read by the game's LIKE: same
 * length, `_` any one character, any case). Keys are grouped by length; for each set of `_` positions a pattern has,
 * the keys of its length are masked there once (a `_` in each), so a lookup is one map read: the 420 keys of one
 * leader share a handful of such sets.
 */
export function keyIndex(keys: Iterable<string>): { find: (pattern: string, except?: string) => string | undefined } {
  const byLength = new Map<number, [string, string][]>();
  for (const k of keys) {
    const u = k.toUpperCase();
    const list = byLength.get(u.length);
    if (list) list.push([k, u]);
    else byLength.set(u.length, [[k, u]]);
  }
  const masks = new Map<string, Map<string, string[]>>();
  return {
    find(pattern, except) {
      const p = pattern.toUpperCase();
      const at: number[] = [];
      for (let i = 0; i < p.length; i++) if (p.charCodeAt(i) === 95) at.push(i);
      const sig = `${p.length}|${at.join(',')}`;
      let masked = masks.get(sig);
      if (!masked) {
        masked = new Map();
        for (const [k, u] of byLength.get(p.length) ?? []) {
          const chars = [...u];
          for (const i of at) chars[i] = '_';
          const m = chars.join('');
          const list = masked.get(m);
          if (list) list.push(k);
          else masked.set(m, [k]);
        }
        masks.set(sig, masked);
      }
      return (masked.get(p) ?? []).find((k) => k !== except);
    },
  };
}

let gameIndex: ReturnType<typeof keyIndex> | undefined;
/** The game's English keys, indexed for {@link keyIndex} (built once). */
export function gameKeyIndex(): ReturnType<typeof keyIndex> {
  return (gameIndex ??= keyIndex(gameTextKeys()));
}

interface PatternRow {
  leader: string;
  type: string;
  /** The pattern before its `%`, upper-cased. */
  literal: string;
}
let patternIndex: { fineBuckets: Map<string, PatternRow[]>; coarseBuckets: Map<string, PatternRow[]>; wild: PatternRow[] } | undefined;
/**
 * The game rows' patterns (every game Response is a literal ending in one `%`), indexed once by the characters
 * {@link fine} reads, else {@link coarse}, else kept apart: a key is checked against two small buckets and the few
 * patterns whose start holds a wildcard there.
 */
function gamePatternIndex(): NonNullable<typeof patternIndex> {
  if (patternIndex) return patternIndex;
  const fineBuckets = new Map<string, PatternRow[]>();
  const coarseBuckets = new Map<string, PatternRow[]>();
  const wild: PatternRow[] = [];
  const push = (m: Map<string, PatternRow[]>, at: string, r: PatternRow) => {
    const list = m.get(at);
    if (list) list.push(r);
    else m.set(at, [r]);
  };
  for (const r of gameResponses()) {
    const literal = r.response.toUpperCase().replace(/%$/, '');
    const row = { leader: r.leader, type: r.type, literal };
    if (literal.includes('%')) wild.push(row);
    else if (indexable(fine(literal), 10)) push(fineBuckets, fine(literal), row);
    else if (indexable(coarse(literal), 4)) push(coarseBuckets, coarse(literal), row);
    else wild.push(row);
  }
  return (patternIndex = { fineBuckets, coarseBuckets, wild });
}

/** Keys already checked against the game's patterns (a key stays the same while its words are typed). */
const rowMatchCache = new Map<string, { leader: string; type: string } | null>();

/** The first game row whose Response pattern matches `key` (so that leader, or every leader for GENERIC, would say it). */
export function gameRowMatching(key: string): { leader: string; type: string } | undefined {
  const cached = rowMatchCache.get(key);
  if (cached !== undefined) return cached ?? undefined;
  const u = key.toUpperCase();
  const { fineBuckets, coarseBuckets, wild } = gamePatternIndex();
  const fits = (r: PatternRow) => (r.literal.includes('%') ? likeMatches(`${r.literal}%`, u) : u.length >= r.literal.length && fitsAt(r.literal, u));
  const found = (fineBuckets.get(fine(u)) ?? []).find(fits) ?? (coarseBuckets.get(coarse(u)) ?? []).find(fits) ?? wild.find(fits);
  if (rowMatchCache.size > 20000) rowMatchCache.clear();
  rowMatchCache.set(key, found ? { leader: found.leader, type: found.type } : null);
  return found ? { leader: found.leader, type: found.type } : undefined;
}
