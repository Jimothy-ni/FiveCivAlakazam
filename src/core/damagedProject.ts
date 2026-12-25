/**
 * A project file 5CAM cannot open, said to the person whose work is in it: what is wrong, whether the work is safe and
 * what to do next, in plain words, with the place in the file apart, for whoever repairs it.
 *
 * `message` is what is wrong and where: all there is to say when the backup copy opens in its place
 * (main/projectFiles.ts). `withNextStep` adds what to do, for when no copy opens.
 *
 * Browser-safe.
 */

const SAFE = '5CAM has not changed the file, and everything else in the project’s folder is as it was, but it found no backup copy that opens.';

export class DamagedProjectError extends Error {
  /** `what`: a sentence's end, after "This project file is damaged:". `where`: the setting in the file, and what it should be. */
  constructor(private readonly what: string, private readonly where: string) {
    super(`This project file is damaged: ${what}. (In the file: ${where}.)`);
    this.name = 'DamagedProjectError';
  }

  get withNextStep(): string {
    return (
      `This project file is damaged: ${this.what}. ${SAFE} If you have another copy of the folder, open that one. ` +
      `If you or another program changed the file, undo that change; or open project.5cam.json in a text editor, put this right, save it, and open the project again. (In the file: ${this.where}.)`
    );
  }
}

/** The same for a file whose text is no project at all: cut short, or written over. */
export const UNREADABLE_PROJECT = `This project file is damaged: it is cut short or its text is garbled, so 5CAM cannot read it. ${SAFE} If you have another copy of the folder, open that one.`;

/** How to open a copy of the project file kept beside it: in a copy of the whole folder, or its pictures would be missing. */
export const openKeptCopy = (copy: string, projectFile: string) =>
  `To open it, copy the whole project folder. In the new folder, delete ${projectFile} if there is one, and rename ${copy} to ${projectFile}. Then open the new folder.`;
