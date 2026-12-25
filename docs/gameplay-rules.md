# Effects during play

A civilization's unique ability can change what happens while a game is played: more yields as cities grow, a
bonus once a technology is known, a reward when a city is conquered. Open the civilization, then **Unique ability**,
then the fold **Effects during play**, below **What should your ability do?**. For a civilization already in the game, choose **Add to your mod** →
**Change a game item**, find the civilization, choose **Change the game’s** followed by its name, and find the fold on
its **Basics** tab.

The game can give many of these effects by itself, from the ability's own boxes and lists. 5CAM offers those first and
takes you to them. Only an effect the game has no setting for runs as a small script while the game plays.

## Through the game's own tables

Each button takes you to the box or list its effect goes in, which you can change like any other:

- **Yields per citizen** and **Yields once a technology is known** open the building every city gets free, and make it
  first if your ability has none. Choose the yields there.
- **Yields from worked improvements** and **Yields per trading partner** open the ability's own list. Add an entry to it.
- **Combat bonus in your lands** makes the promotion for you, with +10%, gives it to every combat type, and opens the
  list that says so. To change the bonus, open the promotion from the side list.

Where the game does it a little differently from what you might expect, the fold says so.

| Effect | Where it goes | What to know |
|---|---|---|
| Yields per citizen | A building every city gets free (the ability's **Free building**), its **Yield for every few citizens** list | Food, production, gold and science only. Every citizen counts, with no upper limit: +1 Gold per 5 citizens is 20 hundredths per citizen, so 7 citizens give 1.4 Gold. Culture and faith per citizen do nothing in the game; use a building by number of citizens (below) for those. |
| Yields once a technology is known | The same free building: its **Technology that adds the extra yields** and **Extra yields after a technology** | Only the yields wait for the technology; anything else the building gives applies from the start. |
| Yields from worked improvements | The ability's **Worked improvements give more** | Per worked tile, with no groups and no upper limit. A pillaged improvement gives nothing. |
| Yields per trading partner | The ability's **Yields for each trade partner** | Gold and culture only, for each other player you trade with in either direction, added to your empire. |
| Combat bonus in your lands | A promotion of this mod with **In your own territory (%)**, which every combat type starts with (**Units of a type start with a promotion**) | The game also counts land whose borders are open to you (a friendly city-state's, a civilization's that opened its borders) and applies where the fight happens. Only combat strength changes there. |

A bonus for every city always goes on that free building: **Give every city a bonus building** on the same tab makes one
(a Monument with none of its effects, no upkeep, only given free) and opens it. For a civilization already in the
game, its ability is a separate item of the game: **Change its unique ability** opens a change to it, with the same boxes.

## Effects that run as a script

An effect the game has no setting for runs as a small script while the game plays, for human and computer players
alike. A mod with one is marked **single player only**. In multiplayer each computer would run it on
its own, and the games could drift apart. In hot seat, where everyone plays on one computer, nobody has
tried it. Mod properties says so in place of the Multiplayer and Hot seat boxes.

Choose one under **Add an effect**, choose **Add effect** and fill in its boxes. If one is wrong, the problem names the
box and **Go to** takes you to it. **Remove** crosses the effect out; **Undo** puts it back where it was.

| Effect | Why it needs a script |
|---|---|
| Conquer a city for an instant reward | The game has no setting for a fixed reward. Its own plunder gold is a random amount that a setting can only make larger or smaller. |
| Conquer a city for a temporary building | The game has no buildings that last a number of turns. |
| Found a city other than your capital, for a building no other city of yours has yet | The ability's free building goes to every city, not only while no other city has it. |
| Open or complete a social policy branch | The bonuses for opening and finishing a branch are the same for every player. |
| Start with a social policy | The game can give a civilization free technologies, units and buildings at the start, but not policies. |
| Adopt a social policy | The game has no setting that pays production when a policy is adopted. An ideology tenet counts too; opening a branch does not. |
| Give a building by number of citizens (for culture, faith or other effects) | The game never adds culture or faith per citizen to a city, and cannot give a building for every few citizens. For food, production, gold or science, 5CAM tells you to use **Yields per citizen** above instead. |
| Have visible resources on or beside a city | The game's own resource bonuses count worked tiles anywhere in the city's land. |
| Place a resource on eligible land | During play, the game's own settings can only let a worked improvement, such as a mine, turn up a resource now and then. |
| Give a building per trade route | The game's own trade bonuses count players, not cities, and go to the empire. |
| Connect your cities to the capital | An ability's own setting for city connections changes gold only. |
| Hold gold during a golden age | The game has no setting that gives a building for gold held. |
| Give civilians or Great People a permanent promotion | The ability's free promotions go to units with a combat type; civilians have none. |
| Meet a city-state at peace | The game has no setting that gives influence on meeting. |
| Finish an improvement, with a railroad on it if you like | The game has no setting for a one-time reward when a tile is finished. |

Give each such effect its own bonus building or promotion. 5CAM tells you when one is used twice, is already given by an
ability, or holds a reward that the script would give again and again.

## A resource scattered over the map

A new resource's **Scatter it over the map** (Where it appears) is a script too, so its mod is single player only as well.
The game's random maps place only the game's own resources, so a new one needs the script. The script runs once, as a
new game starts, and never on loading a save. It puts about the number asked for, for each major civilization in the game,
on tiles the resource's own terrain, land cover, hills and latitude settings allow, spread apart. It leaves alone a tile
with a resource, an owner, a city, a civilization's start, ancient ruins or a natural wonder, and a map that already holds
the resource.

## Check the result

1. In the preview, **What this mod does** lists each effect, its settings in their boxes' words, and that it runs as
   a script. **Files** shows what is written for it.
2. Play once with the civilization and once without it. Go above a number the effect waits for and back below it,
   capture a city, save and load. Check that a reward comes only when it should.
3. Try the computer player as well. The same effects apply to it; they do not teach it new strategies.
