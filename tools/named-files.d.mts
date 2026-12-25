export interface NamedFile {
  file: string;
  line: number;
  name: string;
}
export function missingNames(root: string): NamedFile[];
