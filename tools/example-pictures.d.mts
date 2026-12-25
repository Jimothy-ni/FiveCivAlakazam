export const WIDTH: number;
export const HEIGHT: number;
export const SLUGS: string[];
export function examplePicture(slug: string): { width: number; height: number; data: Uint8Array };
export function pictureFile(slug: string): string;
