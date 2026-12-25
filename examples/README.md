# Example projects

Finished mods to look at, change and learn from. The app offers them under **Start from an example**; here each is a
project folder with its pictures, which **Open project folder** opens. These are the mods as published. For a mod of
your own, start in the app: the copy it makes gets names of its own, so the game can have both on.

The pictures were made for this project and, like the rest of the examples, are under its licence (GPL-3.0-or-later).

| Folder | Title | What it shows |
| --- | --- | --- |
| [`north-pole/`](north-pole/project.5cam.json) | The North Pole, led by Santa Claus | A whole civilization: a leader with his own lines, a unique ability, the Reindeer Sleigh, the Toy Workshop and all their pictures. |
| [`candy-canes/`](candy-canes/project.5cam.json) | Candy Canes | A new luxury resource with its own icons, scattered over Tundra and Snow when a new game starts. |

`project.5cam.json` and this index are written from `src/core/examples.ts`, and `tests/examples.test.ts` checks,
validates and builds each. After changing one there:

```sh
UPDATE_EXAMPLES=1 npx vitest run tests/examples.test.ts
```
