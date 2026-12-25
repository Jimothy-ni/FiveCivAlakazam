/** Original silhouettes in a 100 × 100 box. Use the even-odd rule for the cut-outs in the small previews too. */
/**
 * A sun of 16 rays joined to its disc, straight and wavy by turns, as heralds draw one. The rays join the
 * disc so that it is not taken for an existing emblem.
 */
function sun(): string {
  const at = (turn: number, radius: number) =>
    [50 + Math.sin((turn * Math.PI) / 8) * radius, 50 - Math.cos((turn * Math.PI) / 8) * radius].map((n) => n.toFixed(2)).join(' ');
  const rays = Array.from({ length: 16 }, (_, i) => (i % 2
    ? `Q${at(i - 0.62, 38)} ${at(i - 0.1, 39)}T${at(i + 0.12, 47)}Q${at(i + 0.42, 38)} ${at(i + 0.2, 34)}T${at(i + 0.5, 27)}`
    : `L${at(i, 50)}L${at(i + 0.5, 27)}`));
  return `M${at(-0.5, 27)}${rays.join('')}Z`;
}

export const motifs: Record<string, string> = {
  Sun: sun(),
  Falcon:
    'M50 99L38 84L44 75L37 59L18 66L27 53L10 51L21 41L6 35L18 31L3 14Q22 20 39 36' +
    'L42 30L33 20L44 21Q56 13 63 20Q72 21 71 30Q55 24 61 36Q78 20 97 14L82 31L94 35' +
    'L79 41L90 51L73 53L82 66L63 59L56 75L62 84Z M48 25L55 24L53 28Z',
  Lotus:
    'M50 70Q24 44 50 5Q76 44 50 70Z M41 72Q12 68 10 24L29 35Q27 57 41 72Z' +
    'M59 72Q88 68 90 24L71 35Q73 57 59 72Z M45 78Q11 79 0 51L11 55Q18 73 45 78Z' +
    'M55 78Q89 79 100 51L89 55Q82 73 55 78Z M50 80Q34 94 16 83Q40 103 50 91Q60 103 84 83Q66 94 50 80Z',
  Compass:
    'M50 0L60 35L82 18L65 40L100 50L65 60L82 82L60 65L50 100L40 65L18 82L35 60L0 50L35 40L18 18L40 35Z' +
    'M40 50A10 10 0 1 0 60 50A10 10 0 1 0 40 50Z',
  Crown:
    'M12 68L2 28L27 46L23 15L41 42L50 6L59 42L77 15L73 46L98 28L88 68Z' +
    'M44 55L50 47L56 55L50 63Z M13 74H87L84 85H16Z',
  Peaks:
    'M0 80L21 42L28 53L49 11L69 49L77 36L100 80Z' +
    'M49 32L33 63L48 55L55 63L59 54L69 67Z M12 86H88Q52 96 12 86Z',
  Oak:
    'M40 97Q46 81 43 69L31 58Q16 68 12 54Q-4 54 7 37Q5 25 20 25Q17 9 34 12' +
    'Q50 -7 66 12Q83 9 80 25Q95 25 93 37Q104 54 88 54Q84 68 69 58L57 69Q54 81 60 97Z' +
    'M50 22L45 57L27 41L31 52L50 70L69 52L73 41L55 57Z',
  Star:
    'M50 1L63 35L99 37L71 60L80 95L50 75L20 95L29 60L1 37L37 35Z' +
    'M50 35L46 46L34 47L43 55L40 66L50 59L60 66L57 55L66 47L54 46Z',
  Temple:
    'M2 33L50 6L98 33Z M35 27L50 18L65 27Z M8 38H92V45H8Z M14 49H25V77H14Z' +
    'M34 49H45V77H34Z M55 49H66V77H55Z M75 49H86V77H75Z M9 81H91V86H97V92H3V86H9Z',
  Ship:
    'M44 9L50 3V66H9Q38 38 44 9Z M56 15Q81 32 91 66Q75 58 56 66Z M4 71H96L82 85H19Z' +
    'M15 90Q30 97 50 88Q70 97 85 90Q73 104 50 96Q27 104 15 90Z',
  Moon:
    'M71 6A46 46 0 1 0 94 69A38 38 0 1 1 71 6Z M72 15L78 32L96 38L78 44L72 61L66 44L48 38L66 32Z',
  Flame:
    'M38 97Q-3 82 15 42Q17 58 27 60C14 28 47 31 40 0Q70 15 63 48Q78 44 74 25' +
    'C98 52 94 88 59 97Q75 80 65 63Q64 74 54 77Q60 57 45 42C51 62 20 70 38 97Z',
};

export interface EmblemOptions {
  motif: string;
  background: string;
  foreground: string;
  scale: number;
  x: number;
  y: number;
  source?: CanvasImageSource | undefined;
  style: 'medallion' | 'flat' | 'portrait' | 'square' | 'symbol';
}

type Brush = CanvasRenderingContext2D;

function stops(gradient: CanvasGradient, colours: string[]): CanvasGradient {
  colours.forEach((colour, i) => gradient.addColorStop(i / (colours.length - 1), colour));
  return gradient;
}

function disc(ctx: Brush, radius: number, ink: string | CanvasGradient): void {
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.arc(50, 50, radius, 0, 2 * Math.PI);
  ctx.fill();
}

/** A narrow raised lip, alternating light and dark along the arc like polished brass. */
function rim(ctx: Brush): void {
  disc(ctx, 49.5, '#251709');
  disc(ctx, 49, stops(ctx.createConicGradient(-0.6, 50, 50), [
    '#fce3a3', '#855327', '#ebba6a', '#684125', '#fffac9', '#a67339', '#fff5b5', '#dcab64', '#fce3a3',
  ]));
  disc(ctx, 47.4, stops(ctx.createLinearGradient(20, 12, 80, 88), ['#754120', '#341b0a', '#ffeda0']));
  disc(ctx, 46.6, '#241806');
}

/** A fixed seed keeps the subtle mottling still while positioning the artwork. */
function grain(ctx: Brush): void {
  let seed = 154;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (const colour of ['#ffffff0c', '#0000000e']) {
    ctx.fillStyle = colour;
    for (let i = 0; i < 4200; i++) ctx.fillRect(rand() * 100, rand() * 100, 0.4, 0.4);
  }
}

function dimensions(image: CanvasImageSource): [number, number] {
  if ('naturalWidth' in image) return [image.naturalWidth, image.naturalHeight];
  if ('videoWidth' in image) return [image.videoWidth, image.videoHeight];
  if ('displayWidth' in image) return [image.displayWidth, image.displayHeight];
  const value = (length: number | SVGAnimatedLength) => typeof length === 'number' ? length : length.baseVal.value;
  return [value(image.width), value(image.height)];
}

/** Paint once on a transparent layer. Both the colour relief and the game's white symbol use this same mask. */
function artwork(size: number, o: EmblemOptions, photo: boolean): HTMLCanvasElement {
  const layer = document.createElement('canvas');
  layer.width = layer.height = size;
  const ink = layer.getContext('2d')!;
  const span = (photo ? 100 : 70) * o.scale;
  ink.scale(size / 100, size / 100);
  ink.translate(50 + o.x * 100, 50 + o.y * 100);
  if (o.source) {
    const [w, h] = dimensions(o.source);
    const factor = span / (photo ? Math.min(w, h) : Math.max(w, h));
    ink.imageSmoothingQuality = 'high';
    ink.drawImage(o.source, -w * factor / 2, -h * factor / 2, w * factor, h * factor);
  } else {
    ink.scale(span / 100, span / 100);
    ink.translate(-50, -50);
    ink.fillStyle = o.foreground;
    ink.fill(new Path2D(motifs[o.motif] ?? motifs.Sun), 'evenodd');
  }
  return layer;
}

/** x and y are fractions of the square canvas. The caller supplies its resolution. */
export function drawEmblem(canvas: HTMLCanvasElement, o: EmblemOptions, alpha = false): void {
  const ctx = canvas.getContext('2d')!;
  const size = canvas.width;
  const symbol = alpha || o.style === 'symbol';
  const photo = o.style === 'portrait' || o.style === 'square';
  const metal = o.style === 'medallion' || o.style === 'portrait';
  const art = artwork(size, o, photo);
  const ink = art.getContext('2d')!;
  ink.resetTransform();
  ink.globalCompositeOperation = 'source-in';
  function tint(paint: string | CanvasGradient) {
    ink.fillStyle = paint;
    ink.fillRect(0, 0, size, size);
  }

  ctx.save();
  ctx.setTransform(size / 100, 0, 0, size / 100, 0, 0);
  ctx.clearRect(0, 0, 100, 100);
  if (metal && !symbol) rim(ctx);
  if (o.style !== 'square' && o.style !== 'symbol') {
    ctx.beginPath();
    ctx.arc(50, 50, metal ? 46 : 49.5, 0, 2 * Math.PI);
    ctx.clip();
  }
  if (!symbol && o.style !== 'square') {
    ctx.fillStyle = o.background;
    ctx.fillRect(0, 0, 100, 100);
    if (metal && !photo) {
      ctx.fillStyle = stops(ctx.createRadialGradient(38, 23, 0, 50, 50, 46), [
        '#ffffff46', '#ffffff10', '#0000000a', '#0000002a', '#0000008c',
      ]);
      ctx.fillRect(0, 0, 100, 100);
      grain(ctx);
    }
  }
  if (symbol) {
    tint('#fff');
  } else if (!photo) {
    if (metal) {
      tint('#000');
      ctx.globalAlpha = 0.65;
      ctx.drawImage(art, 0, 1, 100, 100);
      tint('#fff');
      ctx.drawImage(art, 0, -0.46, 100, 100);
      ctx.globalAlpha = 1;
    }
    tint(o.foreground);
    if (metal) {
      ink.globalCompositeOperation = 'source-atop';
      tint(stops(ink.createLinearGradient(0, 0, size * 0.25, size), [
        '#ffffff91', '#ffffff26', '#ffffff00', '#77330035', '#41140075',
      ]));
    }
  }
  ctx.drawImage(art, 0, 0, 100, 100);
  if (metal && !symbol) {
    ctx.fillStyle = stops(ctx.createRadialGradient(50, 50, 40, 50, 50, 46), ['#00000000', '#00000016', '#00000080']);
    ctx.fillRect(0, 0, 100, 100);
  }
  ctx.restore();
}
