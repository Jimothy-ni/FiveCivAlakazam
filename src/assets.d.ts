/** A file the build copies beside the main process (electron-vite), imported as its path. */
declare module '*?asset' {
  const path: string;
  export default path;
}
