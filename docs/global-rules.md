# Game rules: change a rule across the game

Choose **Game rules** in the side list, or **Add to your mod** → **Change a game rule**. Both
open the same page. It takes the full area beside the side list. Browsing adds nothing to your
mod.

**A few to start with** comes first, grouped under **Cities**,
**Growth and happiness**, **Units and combat**, **Culture, science and faith**, **Gold** and
**Setup**. Each box starts at the game's value; type in it to change the rule.

The topics stay beside the boxes. Pick a goal under a heading, such as **Grow cities** under
**Cities and land**, and set as many of its rules as you like. Each goal shows how many rules it holds
and how many of them your mod changes. With the keyboard, **Up** and **Down** go through the topics. **Tab** goes on to the fold of how computer players and city-states think, and then to the boxes. The rules for how computer players
and city-states think are folded under **How computer players and city-states think**. Turn on
**Show game names** under **Settings** only if you also want the game's own names for them. You can see the
original value, and which change holds a value, beside each rule. When you return to an item,
its preview returns too.

## Find a rule

Type a few words in **Find a rule**. Try *city spacing* to set how close cities can be,
*movement cost* for hills and rivers, or *grow faster* to compare the three food settings.
For unit promotions, search *promotion cost*. *Friendship turns shown* finds a rule that changes only
the turns left shown on the relationships screen: how long a declaration of friendship or a
denunciation lasts is set on each game speed (**How long friendships and denouncements last**),
and a peace treaty's length there too. Look under **Gain or lose influence** for gifts to city-states.

Rules whose own name or search words hold what you typed come before those found by their goal or
explanation. A rule the game does not use, or only shows, comes after all of those that change the game,
unless you type its whole name. Choose the goal beside a result to
see that rule first with the other settings for the same task. If nothing matches, try
fewer words or clear the search to browse again.

Choose a topic to leave the search. The search also matches original names and topic titles.
A search for a common word shows the first matches and how many there are.
Add a word to narrow the results, or choose **Show … more rules** to continue.

## Where changes go

Your rule changes are kept in one change called **Game rules**. Your first rule change adds it
to your mod, and it appears under **Your mod** in the side list. The page says where your
changes go: “Your first rule change adds “Game rules” to your mod” before you have one, and
“Your rule changes are kept in “Game rules” in your mod” after. A project made before this
name was used keeps writing into its **Rule changes** change.

If another change in your mod already sets a rule, editing that rule updates that change, and
the box says so. **Open** followed by its name takes you to it. A change you named for what it
is for, such as *Seafaring World*, keeps the rules it holds but is never given a new one from
the **Game rules** page. On its own page, which you open from the side list, a new value goes into it.

In **Find a rule** you can type several words with commas between them, such as *friends, allies*,
to find rules with any of them. A change's own page
remembers what you typed there. It has less room, so there the goals come under the boxes, under **More rules, by goal**,
and **All topics** leads back to them.

**Changed rules** shows the rules you have changed. Clear a box to undo a change. If another
change already set this rule, that earlier value counts again. To remove an empty change, open it
from the side list and choose the **Delete** button at the foot of its page. The game's values
shown are those with every expansion. A rule can depend on the game mode, expansions or other
mods. Test changes in a new game.

## Rules that point to items

Use **Choose game defaults** to pick things like the difficulty for computer players, including
a new difficulty in your mod. Your mod holds one choice for each default, so choosing again
replaces it.

## Rules the game does not use

Not every rule does something. As far as the game's code shows, some do nothing or little, and the rule's box says so:

- **(no effect)**: the game loads the rule but no code uses it (192 rules, among them all
  about cooperating with another leader; they stand under **Rules that change nothing**), nothing reads it at all (1), or it is read where nothing
  in the game as shipped can act on it (65, such as *Weight of first strikes when picking a defender*; its words say
  why). A few of those would act if a mod added what the game has none of: wonders limited to one a team, units that
  hand out experience as they lead, or gold that buys research or culture at once.
- **(fixed by the game)**: the game writes its own number over a mod's value when it loads (12, such
  as the number of players and the tiles in a city's area).
- **(screens only)**: only a screen reads it, so it changes what the screen shows, not the rule (5).
  The friendship and denunciation turns are two of them.
- **(program setting)**: only the game's program reads it (1, the quick save name).
- Rules read by the map scripts work only when a map is made (4, the lake and river settings).

Some rules have limits the game itself sets: a number it divides by must be at least 1, the size of a
random roll cannot be below 0, and a distance it searches tile by tile makes turns very slow past about
20. The box says the limit, and a value past it is refused with the reason and what to type. A project
saved with such a value still opens.

A few rules work only in a corner of the game, and their notes say which: the starting distance
rules only on a map saved from World Builder, the experience of gifted city-state units only for a
civilization whose unique ability raises city-state bonuses.
The [rules set after loading](reference/game-code/keyboard-shortcuts-and-post-defines.md)
include 41 guided choices and seven settings with no known effect. [Look up the game](game-tables.md)
shows them as the game has them.
