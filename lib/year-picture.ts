/**
 * The picture of a year to send, drawn in the browser: nothing about the plays
 * leaves the device until the reader sends it. It has no names of people unless
 * asked for, and never places, lists or notes.
 */
import { boxScale } from "@/lib/year-shelf";

export const PICTURE = { width: 1080, height: 1350 };

const EDGE = 64;
const SHELF_TOP = 250;
const SHELF_BOTTOM = 1150;
const BOARD = 8;
const ROW_GAP = 22;
/** More boxes than this are too small to know */
const MAX_BOXES = 80;
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

/** A cover through our own server: any other would forbid reading the canvas */
export const coverUrl = (src: string, width: 256 | 384 | 640) =>
  `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;

interface Box {
  width: number;
  height: number;
}

/**
 * Boxes on boards, as large as the space allows. Each `size` is the box at scale
 * 1; the result has the left and bottom edge of each, the boards and the scale.
 */
export function packShelf(sizes: Box[], width: number, height: number) {
  const layout = (scale: number) => {
    const gap = 14;
    const rows: Box[][] = [];
    let used = Infinity;
    for (const size of sizes) {
      const box = { width: size.width * scale, height: size.height * scale };
      if (used + box.width + gap > width) {
        rows.push([]);
        used = 0;
      }
      rows.at(-1)!.push(box);
      used += box.width + gap;
    }
    return { rows, height: rows.reduce((sum, row) => sum + Math.max(...row.map((b) => b.height)) + BOARD + ROW_GAP, 0) };
  };

  // The largest scale that fits, between nothing and a box as wide as the board
  let low = 0;
  let high = Math.min(...sizes.map((s) => Math.min((width - 14) / s.width, height / s.height)), 3);
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2;
    if (layout(middle).height <= height) low = middle;
    else high = middle;
  }
  const { rows, height: used } = layout(low);
  // What is left over goes between the rows
  const air = ROW_GAP + Math.min(40, (height - used) / rows.length);

  const boards: number[] = [];
  const boxes: (Box & { left: number; bottom: number })[] = [];
  let top = 0;
  rows.forEach((row, i) => {
    const bottom = top + Math.max(...row.map((b) => b.height));
    const taken = row.reduce((sum, b) => sum + b.width, 0);
    // Full rows reach both ends; the last one stays together at the left
    const gap = i < rows.length - 1 ? (width - taken) / row.length : 14;
    let left = gap / 2;
    for (const box of row) {
      boxes.push({ ...box, left, bottom });
      left += box.width + gap;
    }
    boards.push(bottom);
    top = bottom + BOARD + air;
  });
  return { boxes, boards };
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    // One missing cover must not cost the picture
    image.onerror = () => resolve(null);
    image.src = src;
  });

/** Break words into lines no wider than `width` */
function wrap(context: CanvasRenderingContext2D, text: string, width: number, most: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const longer = line ? `${line} ${word}` : word;
    if (line && context.measureText(longer).width > width) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  lines.push(line);
  return lines.length > most ? [...lines.slice(0, most - 1), `${lines[most - 1]}…`] : lines;
}

export interface PictureContent {
  year: number;
  headline: string;
  /** Under the shelf */
  footer: string;
  /** In the order they stand */
  games: { name: string; image: string | null; count: number }[];
}

export async function drawYearPicture({ year, headline, footer, games }: PictureContent): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = PICTURE.width;
  canvas.height = PICTURE.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot draw the picture");
  const inner = PICTURE.width - 2 * EDGE;

  // The most played, still in their order
  const least = [...games].sort((a, b) => b.count - a.count)[MAX_BOXES - 1]?.count ?? 0;
  const shown = games.filter((g) => g.count >= least).slice(0, MAX_BOXES);
  const covers = await Promise.all(shown.map((g) => (g.image ? loadImage(coverUrl(g.image, 256)) : null)));
  const most = Math.max(...games.map((g) => g.count));

  context.fillStyle = "#0c0a09";
  context.fillRect(0, 0, PICTURE.width, PICTURE.height);
  context.fillStyle = "#d6d3d1";
  context.font = `400 36px ${FONT}`;
  context.fillText(`Our ${year} in board games`, EDGE, 100);
  context.fillStyle = "#fafaf9";
  let size = 80;
  do context.font = `600 ${size}px ${FONT}`;
  while (context.measureText(headline).width > inner && (size -= 2) > 30);
  context.fillText(headline, EDGE, 186);

  const { boxes, boards } = packShelf(
    shown.map((game, i) => {
      const cover = covers[i];
      const side = 60 * boxScale(game.count, most);
      const ratio = cover ? Math.min(2, Math.max(0.5, cover.naturalWidth / cover.naturalHeight)) : 1;
      return { width: side * Math.sqrt(ratio), height: side / Math.sqrt(ratio) };
    }),
    inner,
    SHELF_BOTTOM - SHELF_TOP
  );
  boxes.forEach(({ left, bottom, width, height }, i) => {
    const x = EDGE + left;
    const y = SHELF_TOP + bottom - height;
    const cover = covers[i];
    context.save();
    context.beginPath();
    context.roundRect(x, y, width, height, [6, 6, 0, 0]);
    context.clip();
    if (cover) {
      // Only a cover of a very unusual shape is not filled out
      const fit = Math.min(width / cover.naturalWidth, height / cover.naturalHeight);
      const w = cover.naturalWidth * fit;
      const h = cover.naturalHeight * fit;
      context.drawImage(cover, x + (width - w) / 2, y + height - h, w, h);
    } else {
      context.fillStyle = "#44403c";
      context.fillRect(x, y, width, height);
      context.fillStyle = "#fafaf9";
      context.font = `600 ${Math.max(12, width / 7)}px ${FONT}`;
      wrap(context, shown[i].name, width - 12, 3).forEach((line, n) =>
        context.fillText(line, x + 6, y + (n + 1) * Math.max(14, width / 6), width - 12)
      );
    }
    context.restore();
  });
  context.fillStyle = "#5c4a3d";
  for (const bottom of boards) context.fillRect(EDGE, SHELF_TOP + bottom, inner, BOARD);

  context.fillStyle = "#fafaf9";
  context.font = `400 34px ${FONT}`;
  const end = SHELF_TOP + boards.at(-1)! + BOARD;
  wrap(context, footer, inner, 2).forEach((line, i) => context.fillText(line, EDGE, end + 70 + i * 48));

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be made"))), "image/png")
  );
}
