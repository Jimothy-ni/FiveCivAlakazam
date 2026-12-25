# FiveCivAlakazam

![A smiling crown popping out of a magician's hat](build/icons/128.png)

Make your own Civilization V mods by filling in forms: new civilizations, units, buildings, technologies, eras,
policies, beliefs and more, or changes to what is already in the game. No programming needed.

FiveCivAlakazam (5CAM for short) is a free program for Windows and Linux. You choose what you want to make, fill
in its name, pictures and numbers, and press one button to put the mod in your game. You don't need the official modding
tools or any other modding program.

This is a fan project, made for fun. It is not an official tool of any kind, and there is no plan or promise of
updates. If something goes wrong, do say so: if I make another version, I'll try to fix it in that one.

What 5CAM says about the game comes from reading the game's data and code. Most of what it can make has not been tried in
the real game yet, so some of it may not work the way the forms say.

![The North Pole example open in FiveCivAlakazam: the parts of the mod on the left, the form for the civilization in the middle, and what the mod does on the right](docs/img/north-pole.png)

- [What you need](#what-you-need)
- [Download](#download)
- [Your first mod](#your-first-mod)
- [Two examples to look inside](#two-examples-to-look-inside)
- [What it can and can't make](#what-it-can-and-cant-make)
- [Files on your computer, and how to remove them](#files-on-your-computer-and-how-to-remove-them)
- [Help and problems](#help-and-problems)
- [For modders and programmers](#for-modders-and-programmers)
- [Licence](#licence)

## What you need

- **Civilization V with the Brave New World expansion.** 5CAM is built on Brave New World's version of the game.
  You can make a mod without the game on your computer, but you need it to play what you made.
- **A computer that runs 5CAM:**
  - Windows 10 or later, 64-bit.
  - Linux, 64-bit (x86-64): a version of Ubuntu, Fedora, Debian or a similar system that still gets updates.

## Download

Get 5CAM from the [Releases page](https://github.com/Jimothy-ni/FiveCivAlakazam/releases). Open the newest release and,
under **Assets**, pick one file:

| Your computer | File name ends in | What it is |
| --- | --- | --- |
| Windows | `win-x64-setup.exe` | Installs 5CAM. It asks whether to install it for you alone or for everyone who uses the computer. Choose this one if you are not sure. |
| Windows | `win-x64-portable.exe` | Runs without installing. Keep it anywhere, even on a USB stick. It is slower to start. |
| Linux | `linux-x86_64.AppImage` | One file that runs without installing. |

The files called "Source code" are for programmers.

These files have had very little testing. The Linux one has been started and looked through. The Windows version has been
opened and tried on Linux, through Proton, but not on Windows itself.

5CAM does not look for new versions. The start page says which one you have.

### The warning when you first open it

Windows warns about programs whose maker has not paid for a signing certificate. 5CAM has none, so you will
probably see a warning. Only go on if you got the file from the Releases page above.

- **Windows** may say "Windows protected your PC". Choose **More info**, then **Run anyway**. Your browser may also ask
  whether to keep the file. If Windows blocks it and offers no **Run anyway**, Smart App Control is on: Windows 11 then
  opens no unsigned program that it does not know, 5CAM included. You can turn it off under Windows Security → **App &
  browser control**, but it guards the whole computer, so think twice.
- **Linux** gives no warning, but you have to allow the file to run: right-click it, open its properties and tick the box
  that lets it run as a program. If nothing happens when you open it, your system may need the package
  called `libfuse2` (`libfuse2t64` on Ubuntu 24.04 and later).

## Your first mod

This makes a bakery that every city can build.

1. Start Civilization V once, if you never have. That makes the folder your mods go in.
2. Open 5CAM. Under **New project**, type a **Mod name**. **Its folder** shows where 5CAM will keep your work; choose
   **Change place…** to have it somewhere else. Then choose **Create project**.
3. **Add to your mod** opens. Under **To start with**, choose **Create a building**.
4. Type its name, such as *Bakery*. **Based on** says which of the game's buildings it starts as a copy of: a Library, until
   you choose another. It keeps what that building does, here the Library's science, unless you change it.
5. Open the **What it gives** tab. Under **Yields added to the city**, give it 2 Food.
6. Look at **What this mod does** beside the form. It says in plain words what your mod will do. If something is wrong or
   missing, the form lists it at the top, with a **Go to** button that takes you to the right box.
7. In the side list under **Export**, choose **Export to Civilization V**. The first time, 5CAM asks for the game's MODS
   folder and starts looking in the likely place. If you choose another folder, it says so: the game would not find the mod.
8. Start Civilization V and choose **Mods**. Tick your mod to enable it, choose **Next**, and set up a game from the Mods
   screen. A game started from the main menu leaves your mod out.

Your work is saved as you type. To change your mod later, open it in 5CAM, make the change, export again and start a new
game. Keep a save you care about away from a mod you are still changing. **Health**, in the pane beside the form, lists
what in your mod nobody has tried in a game yet.

Next: [make your first civilization](docs/first-civilization.md). More help: [the guides](docs/README.md).

## Two examples to look inside

On the start page, under **Start from an example**:

- **The North Pole, led by Santa Claus**: a whole civilization with its leader, a unique ability, the Reindeer Sleigh, the
  Toy Workshop and all their pictures.
- **Candy Canes**: a new luxury resource scattered over the snow and tundra when a new game starts.

Choose **Make a project from it**. You get your own copy, so change anything you like.

## What it can and can't make

You can make new:

- civilizations with their leader, unique ability, unique units and unique buildings
- units, promotions, buildings and world wonders
- technologies, eras, social policies, religions and beliefs
- resources, tile improvements, city-states and Great Works
- game speeds, difficulty levels, victories and World Congress proposals

You can also change most of what is already in the game, from the Scout's promotions to how far apart cities must be, add
your own pictures, music, maps and models, and translate your texts into the other languages the game comes in.

You can't make:

- new windows and buttons, or a different interface
- effects that need their own program, beyond the ones 5CAM offers under **Effects during play**
- new 3D models or animations. You can use a model you already have, or the look of something in the game
- scenarios with their own story and goals

Some effects run as a small script that 5CAM writes for you. A mod with one is marked for single player only, and 5CAM
tells you when that happens.

5CAM does not put mods on the Steam Workshop. **Zip to share** under **Export options** makes a `.zip` to send to a friend;
**Change…** there chooses the folder it goes in. They unpack it into their own MODS folder, so that the mod's folder lies directly in MODS, and tick the mod in the game's
Mods screen. The game does not read a `.zip`. On Windows the folder is
`Documents\My Games\Sid Meier's Civilization 5\MODS`; the game makes it the first time it runs.

## Files on your computer, and how to remove them

5CAM never changes the game's own files. It writes in three places, and a fourth if you ask for a zip in a folder of your own:

1. **Your project folder**, the one you chose: `project.5cam.json`, a backup of it, a folder `assets` with your pictures and
   sounds, and a folder `build` if you export there. Pictures and sounds your mod no longer uses go to the bin after a save,
   unless a copy of `project.5cam.json` in the folder still uses them.
2. **The game's MODS folder**, when you export: one folder for each version of your mod. 5CAM only replaces a folder it made
   for the same mod, and asks first if anything in it was added or changed.
3. **Its own settings**: the folders you chose for exports, zips and new projects, light or dark, your recent projects and the window's temporary files. They are in
   `%APPDATA%\fivecivalakazam` on Windows and
   `~/.config/fivecivalakazam` on Linux. On Linux the browser engine inside 5CAM also makes a small store for
   security certificates that other programs can share: `~/.local/share/pki/nssdb`, unless you have one in `~/.pki/nssdb`.
4. **The folder you chose for the zip to share**, if you chose one: the zip of each version. Until then it goes in the project
   folder's `build`.

It reads the game's folder only to show you what the game's leaders say, and Steam's list of folders to find the game.

There is no account and no advertising, and 5CAM sends nothing about you or your mods anywhere. The one thing it fetches is
a spelling dictionary, which the browser engine inside it downloads from Google.

**To remove 5CAM:** on Windows, uninstall it like any other program, or delete the portable file. On
Linux, delete the AppImage. Then delete the settings folder above if you want nothing left. Your projects
and exported mods stay until you delete them yourself.

**To remove a mod:** untick it in the game's Mods screen, then delete its folder from the MODS folder.

## Help and problems

- A mod loads but does nothing? Open **Troubleshooting** in the preview, or read [the same page here](docs/debugging.md).
- Something in 5CAM is wrong or hard to understand? [Open an issue](https://github.com/Jimothy-ni/FiveCivAlakazam/issues).
  Say what you did, what you expected and what happened, and which version you have (it is on the start page). If it is
  about one mod, a zip of its project folder helps most. Everyone can see what you attach. I may not answer, and a fix
  comes only if there is another version.

## For modders and programmers

A mod from 5CAM is an ordinary mod: XML, SQL, pictures and a `.modinfo` file, all readable. **Files** in the preview shows
the text files as you work.

- [How the code works and how to build it](docs/codebase/README.md)
- [What 5CAM writes for each effect](docs/methods.md) and [which of the game's tables it covers](docs/db-coverage.md)
- [Facts about the game's database](docs/civ5-notes.md) and [notes from the game's code](docs/reference/game-code/README.md)
- [What nobody has tried in the game yet](docs/game-tests.md)
- [The changelog](CHANGELOG.md)

## Licence

5CAM is free software under the [GNU General Public License](LICENSE), version 3 or, if you prefer, any later version. It
comes with no warranty. The two examples and their pictures were made for this project and have the same licence. The
other software in the downloads is listed in [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt) with its licences: what
5CAM runs on, and what the Windows and Linux files add around it. The browser engine's own long list comes with the app, as
`LICENSES.chromium.html`.

The game's data is not this project's, and its licence does not cover it: the copy in
[docs/reference/civ5db](docs/reference/civ5db/README.md) and the lists made from the game's files inside the program (names
of its units, texts, sounds and maps, and its numbers; that page names the files).

Civilization, Civilization V, 2K and Firaxis Games are trademarks of Take-Two Interactive Software, Inc. 5CAM is not made,
supported or approved by Take-Two, 2K or Firaxis Games.
