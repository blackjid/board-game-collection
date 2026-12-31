/**
 * Draws a year's film (lib/year-film.ts) with three.js. Loaded only when someone
 * plays it. Every frame is worked out from the time alone, so the film can be
 * paused and moved to any place.
 */
import * as THREE from "three";
import type { FilmBox, FilmScript } from "@/lib/year-film";
import { counted } from "@/lib/utils";
import { coverUrl } from "@/lib/year-picture";
import { boxScale } from "@/lib/year-shelf";

/** Height of the view at distance 1: a 35° lens */
const LENS = 2 * Math.tan((35 / 2) * (Math.PI / 180));
const ROW = 1.66;
const PITCH = 1.42;
const THICK = 0.09;
/** Of a person's shelf: from one to the next, and its name above the board */
const PERSON_ROW = 1.86;
const PERSON_LABEL = 1.42;
/** Of the games two people shared */
const SHARED_ROW = 1.34;
const SHARED_PITCH = 1.06;
/** Light units of three.js, for lights that do not weaken with distance */
const LIGHT = Math.PI;
const DUST = 140;
const BACK = "#0c0a09";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (t: number, a: number, b: number) => {
  const k = clamp((t - a) / (b - a));
  return k * k * k * (k * (k * 6 - 15) + 10);
};
/** On from a to b, softly */
const between = (t: number, a: number, b: number, soft = 0.55) =>
  ease(t, a, a + soft) * (b === Infinity ? 1 : 1 - ease(t, b - soft, b));
/** At an even pace, with a soft start and end */
const glide = (t: number, a: number, b: number) => {
  const k = clamp((t - a) / (b - a));
  return k < 0.2 ? (k * k) / 0.32 : k > 0.8 ? 1 - ((1 - k) * (1 - k)) / 0.32 : (k - 0.1) / 0.8;
};
/** A box dropped on wood */
const bounce = (k: number) =>
  k < 0.62 ? (k / 0.62) ** 2
  : k < 0.86 ? 1 - 0.07 * (1 - ((k - 0.74) / 0.12) ** 2)
  : k < 1 ? 1 - 0.018 * (1 - ((k - 0.93) / 0.07) ** 2)
  : 1;
/** Colours as they were mixed for this light, not as sRGB */
const paint = (hex: string) => new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);

/** The lamp, and what the hours of a day make of it */
const [LAMP, MORNING, EVENING] = ["#ffdcae", "#fff6ea", "#ff9d52"].map(paint);

const FLOW = `varying vec2 v;uniform sampler2D c;uniform float t,r,o;
vec3 soft(vec2 u){vec3 s=vec3(0.);for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){vec2 p=clamp(u+vec2(float(i),float(j))*.12,.03,.97);s+=texture2D(c,p).rgb;}return s/9.;}
float n(vec2 q){return sin(q.x+sin(q.y*1.3+t*.42))*.5+sin(q.y*.9-t*.34+sin(q.x*1.1-t*.26))*.5;}
void main(){vec2 q=vec2(v.x*r,v.y)*3.;float a=n(q),b=n(q.yx*1.2+3.1+a);vec3 col=soft(v+vec2(a,b)*.17);
float g=dot(col,vec3(.3,.59,.11));col=mix(vec3(g),col,1.15);float light=pow(1.-abs(sin(q.x*1.1+q.y*.6+a*1.9+t*.24)),3.);
col+=col*light*.14;col*=.7-.4*length(v-.5);col=mix(col,vec3(.17,.12,.09),.3);gl_FragColor=vec4(col,o);}`;

/** A band of light over a cover, and glints at its edges. The plane is 1.5 times the box */
const SHINE = `varying vec2 v;uniform float p,g,seed;uniform vec2 size;
float glint(vec2 d,float r){vec2 e=sqrt(abs(d)+1e-5);float a=(e.x+e.y)/sqrt(max(r,1e-4));return smoothstep(1.,.25,a)+.35*exp(-dot(d,d)/(r*r*.05+1e-5));}
void main(){vec2 q=(v-.5)*1.5;vec2 a=step(abs(q),vec2(.5));float band=q.x+q.y*.45-mix(-1.,1.,p);
float light=(exp(-band*band*45.)*.26+exp(-band*band*7.)*.07)*a.x*a.y;
if(g>0.)for(int i=0;i<4;i++){float n=float(i);vec2 h=fract(sin(vec2(n*3.1+seed,n*5.7+seed*1.7))*4375.8);
vec2 at=mod(n,2.)<1.?vec2(h.x-.5,(n<2.?.5:-.5)):vec2((n<2.?.5:-.5),h.y-.5);float k=clamp(p*1.9-.35-n*.18,0.,1.);
light+=glint((q-at)*size,.3*sin(3.1416*k))*step(.001,k)*step(k,.999);}
gl_FragColor=vec4(vec3(1.,.93,.78)*light,1.);}`;

type Cover = HTMLCanvasElement;

/** The cover on a canvas of its own shape; the name on a plain box without one */
function drawCover(box: FilmBox, image: HTMLImageElement | null): Cover {
  const canvas = document.createElement("canvas");
  canvas.width = image?.naturalWidth || 300;
  canvas.height = image?.naturalHeight || 300;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("No canvas");
  if (image) {
    context.drawImage(image, 0, 0);
    return canvas;
  }
  context.fillStyle = "#57534e";
  context.fillRect(0, 0, 300, 300);
  context.fillStyle = "#fafaf9";
  context.font = "600 38px system-ui, sans-serif";
  let line = "";
  let y = 56;
  for (const word of box.name.split(" ")) {
    if (line && context.measureText(`${line} ${word}`).width > 260) {
      context.fillText(line, 20, y, 260);
      line = word;
      y += 46;
    } else line = line ? `${line} ${word}` : word;
  }
  context.fillText(line, 20, y, 260);
  return canvas;
}

const loadCover = (box: FilmBox, size: 256 | 384 | 640) =>
  new Promise<Cover>((resolve, reject) => {
    const finish = (image: HTMLImageElement | null) => {
      try {
        resolve(drawCover(box, image));
      } catch (error) {
        reject(error);
      }
    };
    if (!box.image) return finish(null);
    const image = new Image();
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    image.src = coverUrl(box.image, size);
  });

/** The colour of a cover's left edge, for the sides of its box */
function sideColour(cover: Cover): THREE.Color {
  const { data } = cover.getContext("2d")!.getImageData(0, 0, Math.min(3, cover.width), cover.height);
  const sum = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += data[i + k];
  const [r, g, b] = sum.map((v) => Math.round(v / (data.length / 4)));
  return paint(`rgb(${r},${g},${b})`).multiplyScalar(0.75);
}

/** The same cover without its colours, as if long forgotten */
function fadedCover(cover: Cover): Cover {
  const canvas = document.createElement("canvas");
  canvas.width = cover.width;
  canvas.height = cover.height;
  const context = canvas.getContext("2d")!;
  context.drawImage(cover, 0, 0);
  for (const [how, colour] of [["saturation", "#777"], ["multiply", "#8a8078"]] as const) {
    context.globalCompositeOperation = how;
    context.fillStyle = colour;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

/** Columns and size of a cell, for the largest that fit */
function gridOf(count: number, width: number, height: number, most: number) {
  const cell = (columns: number) => Math.min(width / columns, height / Math.ceil(count / columns), most);
  let columns = 1;
  for (let n = 2; n <= count; n++) if (cell(n) > cell(columns) + 1e-6) columns = n;
  const size = cell(columns);
  return {
    size,
    at(i: number): [x: number, y: number] {
      const line = Math.floor(i / columns);
      const inLine = Math.min(columns, count - line * columns);
      return [((i % columns) - (inLine - 1) / 2) * size, ((Math.ceil(count / columns) - 1) / 2 - line) * size];
    },
  };
}

type Mesh = THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial[]>;

interface Placed {
  mesh: Mesh;
  w: number;
  h: number;
  /** Size on the wall */
  scale: number;
  month: number;
  /** On the long shelf */
  x: number;
  y: number;
  land: number;
  /** On the wall */
  wx: number;
  wy: number;
}

interface PlaceBox {
  mesh: Mesh;
  w: number;
  h: number;
  x: number;
  y: number;
  at: number;
}

/** A smooth way through the points that never turns back */
function smoothPath(points: [number, number][]) {
  const slopes = points.slice(1).map(([t, x], i) => (x - points[i][1]) / (t - points[i][0]));
  const tangents = points.map((_, i) => {
    const [a, b] = [slopes[i - 1], slopes[i]];
    return a && b ? (2 * a * b) / (a + b) : 0;
  });
  return (time: number) => {
    const end = points.length - 1;
    if (time >= points[end][0]) return points[end][1];
    let i = 0;
    while (time > points[i + 1][0]) i++;
    const [[t0, x0], [t1, x1]] = [points[i], points[i + 1]];
    const d = t1 - t0;
    const k = clamp((time - t0) / d);
    const [k2, k3] = [k * k, k * k * k];
    return (
      (2 * k3 - 3 * k2 + 1) * x0 + (k3 - 2 * k2 + k) * d * tangents[i] +
      (3 * k2 - 2 * k3) * x1 + (k3 - k2) * d * tangents[i + 1]
    );
  };
}

export interface Stage {
  draw(time: number): void;
  resize(): void;
  /** Fewer points on a device that cannot keep up */
  easeOff(): void;
  dispose(): void;
}

/**
 * @param words holds the text, placed by YearFilm: [data-month], [data-caption],
 * [data-place] and [data-person], each in the order of the script
 */
export async function setStage(
  canvas: HTMLCanvasElement,
  words: HTMLElement,
  film: FilmScript,
  signal: AbortSignal
): Promise<Stage> {
  const size = film.boxes.length > 40 ? 256 : 384;
  const covers = await Promise.all(film.boxes.map((box, i) => loadCover(box, i === film.top?.box ? 640 : size)));
  signal.throwIfAborted();

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BACK);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 400);

  const sky = new THREE.HemisphereLight(paint("#ffe9cf"), paint("#2a1d14"), 0);
  const lamp = new THREE.SpotLight(LAMP, 0, 0, 0.62, 0.9, 0);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.bias = -0.0005;
  lamp.shadow.radius = 4;
  scene.add(sky, lamp, lamp.target);

  const back = new THREE.Mesh(
    new THREE.PlaneGeometry(600, 400),
    new THREE.MeshStandardMaterial({ color: paint("#2b221c"), roughness: 1 })
  );
  back.position.z = -0.32;
  back.receiveShadow = true;
  scene.add(back);

  const wood = new THREE.MeshStandardMaterial({ color: paint("#7a5f47"), roughness: 0.8 });
  const plank = new THREE.BoxGeometry(1, THICK, 0.8);
  /** As many boards as asked for, made when first needed */
  const boardPool = () => {
    const pool: THREE.Mesh[] = [];
    return (count: number) => {
      while (pool.length < count) {
        const board = new THREE.Mesh(plank, wood);
        board.castShadow = board.receiveShadow = true;
        scene.add(board);
        pool.push(board);
      }
      return pool;
    };
  };
  const longBoards = boardPool();
  const wallBoards = boardPool();
  const placeBoards = boardPool();
  const personBoards = boardPool();
  const sharedBoards = boardPool();

  const speck = document.createElement("canvas");
  speck.width = speck.height = 32;
  const speckInk = speck.getContext("2d")!;
  const glow = speckInk.createRadialGradient(16, 16, 0, 16, 16, 16);
  glow.addColorStop(0, "#fff");
  glow.addColorStop(1, "#fff0");
  speckInk.fillStyle = glow;
  speckInk.fillRect(0, 0, 32, 32);
  const dust = new THREE.Points(
    new THREE.BufferGeometry(),
    new THREE.PointsMaterial({ color: paint("#ffdcae"), map: new THREE.CanvasTexture(speck), transparent: true, depthWrite: false })
  );
  const seeds = Array.from({ length: DUST }, (_, i) => [0.5, 1.3, 2.7].map((k) => Math.abs(Math.sin(i * 12.9898 * k) * 43758.5453) % 1));
  const specks = new THREE.BufferAttribute(new Float32Array(DUST * 3), 3);
  dust.geometry.setAttribute("position", specks);
  dust.frustumCulled = false;
  scene.add(dust);

  // The light behind the most played game
  const colours = (box: number) => {
    const small = document.createElement("canvas");
    small.width = small.height = 16;
    small.getContext("2d")!.drawImage(covers[box], 0, 0, 16, 16);
    return new THREE.CanvasTexture(small);
  };
  const flowMaterial = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      c: { value: colours(film.top?.box ?? 0) }, t: { value: 0 }, r: { value: 1 }, o: { value: 0 },
    },
    vertexShader: "varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: FLOW,
    depthTest: false,
    depthWrite: false,
  });
  const flow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flowMaterial);
  flow.renderOrder = 1;
  scene.add(flow);

  const most = Math.max(...film.boxes.map((b) => b.count));
  const boxes: Placed[] = film.boxes.map((box, i) => {
    const cover = covers[i];
    // All the same area, in the shape of their cover
    const unit = 1 / Math.sqrt(cover.width * cover.height);
    const [w, h] = [cover.width * unit, cover.height * unit];
    const geometry = new THREE.BoxGeometry(w, h, 0.3);
    geometry.clearGroups();
    geometry.addGroup(0, 24, 1);
    geometry.addGroup(24, 6, 0);
    geometry.addGroup(30, 6, 1);
    const map = new THREE.CanvasTexture(cover);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const mesh: Mesh = new THREE.Mesh(geometry, [
      new THREE.MeshStandardMaterial({ map, roughness: 0.7, emissive: "#ffffff", emissiveMap: map, emissiveIntensity: 0 }),
      new THREE.MeshStandardMaterial({ color: sideColour(cover), roughness: 0.8 }),
    ]);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return { mesh, w, h, scale: 0.85 * boxScale(box.count, most), month: box.month, x: 0, y: 0, land: 0, wx: 0, wy: 0 };
  });

  /** Another of the same box, one that can fade if it has materials of its `own` */
  const copyOf = (index: number, own = false) => {
    const { mesh: { geometry, material } } = boxes[index];
    const mesh: Mesh = new THREE.Mesh(geometry, own ? material.map((m) => m.clone()) : material);
    mesh.visible = false;
    if (own) for (const m of mesh.material) m.transparent = true;
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  // A game played twice that day is there twice
  const dayBoxes = (film.day?.boxes ?? []).map((index, i, all) => ({ index, copy: all.indexOf(index) < i ? copyOf(index) : null }));
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: BACK, transparent: true, depthWrite: false }));
  veil.visible = false;
  scene.add(veil);

  /** Light that passes over a box: over the new ones, and the one that is back */
  const shineOf = (index: number, glints: boolean) => {
    const { mesh: source, w, h } = boxes[index];
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { p: { value: 0 }, g: { value: Number(glints) }, seed: { value: index + 1 }, size: { value: new THREE.Vector2(w, h) } },
      vertexShader: "varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: SHINE,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.5, h * 1.5).translate(0, 0, 0.17), material);
    mesh.renderOrder = 2;
    mesh.visible = false;
    source.add(mesh);
    return (progress: number) => {
      mesh.visible = progress > 0 && progress < 1;
      material.uniforms.p.value = progress;
    };
  };
  const newShine = (film.fresh?.boxes ?? []).map((index) => shineOf(index, true));
  const backShine = film.back && shineOf(film.back.box, false);

  const old = film.back && copyOf(film.back.box, true);
  if (old) {
    old.castShadow = false;
    old.renderOrder = 1;
    const map = new THREE.CanvasTexture(fadedCover(covers[film.back!.box]));
    map.colorSpace = THREE.SRGBColorSpace;
    Object.assign(old.material[0], { map, emissiveIntensity: 0 });
    old.material[1].color.set("#57534e");
  }

  const persons = (film.people?.rows ?? []).map((row) => ({
    ...row,
    boxes: row.boxes.map((index) => ({ index, mesh: copyOf(index), w: boxes[index].w, h: boxes[index].h })),
  }));
  // Each comes from both shelves, and the two become one
  const shared = (film.pair?.boxes ?? []).map(({ box: index, big }) => ({
    index, big, w: boxes[index].w, h: boxes[index].h, from: [copyOf(index), copyOf(index)],
  }));
  const placeCount = Math.max(20, (film.places?.rows ?? []).reduce((sum, row) => sum + row.boxes.length, 0));
  let nth = 0;
  const stays = (film.places?.rows ?? []).map((row) => ({
    count: row.count,
    boxes: row.boxes.map((index): PlaceBox => ({
      mesh: copyOf(index),
      w: boxes[index].w,
      h: boxes[index].h,
      x: 0,
      y: 0,
      at: film.places!.from + 1.6 + nth++ * (3.2 / placeCount),
    })),
    labelY: 0,
  }));

  // Text
  const all = (name: string) => [...words.querySelectorAll<HTMLElement>(`[data-${name}]`)];
  const captionEls = all("caption");
  const placeEls = all("place");
  const personEls = all("person");
  const [monthEl] = all("month");

  const { day, back: returning, wall, fresh, top, people, pair, places } = film;
  // All that is below the wall
  const below = places || people ? { from: (places ?? people)!.from, to: (pair ?? people ?? places)!.to } : null;
  // The count waits while a moment is told
  const stops = film.captions.filter((c) => c.at === "low");
  const moving = (from: number, to: number) =>
    to - from - stops.reduce((sum, c) => sum + Math.max(0, Math.min(to, c.to) - Math.max(from, c.from)), 0);
  const panEnd = wall;
  const lastMonth = film.months.at(-1)!;

  let lowPower = false;
  const measure = () => {
    const width = canvas.clientWidth || 1;
    const height = canvas.clientHeight || 1;
    const aspect = width / height;
    const narrow = aspect < 0.9;
    const rows = Math.min(narrow ? 3 : 2, boxes.length);
    renderer.setPixelRatio(Math.min(devicePixelRatio, lowPower ? 1 : 2));
    renderer.setSize(width, height, false);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    // The long shelf
    boxes.forEach((box, i) => {
      const row = i % rows;
      box.x = Math.floor(i / rows) * PITCH + (row - 1) * 0.16;
      box.y = (rows - 1 - row) * ROW;
    });
    const distance = Math.max(3.5 / (LENS * aspect), (rows * ROW + 1.5) / LENS / 0.76);
    const length = Math.floor((boxes.length - 1) / rows) * PITCH;
    // A little behind, so the newest box is not at the edge of an empty half
    const behind = narrow ? 0.5 : 0.9;
    const cameraX = smoothPath(film.camera.map(([time, box]) => [time, clamp((box / rows - behind) * PITCH, 0, length)]));
    const half = (distance * LENS * aspect) / 2;
    let time = 1.3;
    boxes.forEach((box, i) => {
      while (time < panEnd - 0.4 && cameraX(time) < box.x - half * 0.62) time += 0.02;
      box.land = time + (time === 1.3 ? 0.4 + i * 0.17 : (i % rows) * 0.16);
      for (const { box: last, until } of film.due) if (i > last) box.land = Math.max(box.land, until - 0.2 + (i - last) * 0.14);
      const due = film.due.find((d) => i <= d.box);
      if (due) box.land = Math.min(box.land, due.time + (i % rows) * 0.1);
      box.land = Math.min(box.land, panEnd - 0.3);
    });

    // The wall: rows of boxes sized by their plays, as wide as suits the screen
    const wide = clamp(Math.sqrt((boxes.reduce((sum, b) => sum + b.w * b.scale + 0.14, 0) * 1.55 * aspect) / 0.62), 4.2, 22);
    const lines: Placed[][] = [[]];
    let used = 0;
    for (const box of boxes) {
      const width = box.w * box.scale + 0.14;
      if (used + width > wide && used > 0) {
        lines.push([]);
        used = 0;
      }
      lines.at(-1)!.push(box);
      used += width;
    }
    const wallShelves: number[] = [];
    let y = 0;
    for (const line of lines.toReversed()) {
      const sum = line.reduce((s, b) => s + b.w * b.scale, 0);
      // One row alone stands in the middle, the last of many at the left
      const gap = line === lines.at(-1) ? 0.16 : (wide - sum) / line.length;
      let x = length - (lines.length === 1 ? sum + gap * line.length : wide) / 2 + gap / 2;
      for (const box of line) {
        box.wx = x + (box.w * box.scale) / 2;
        box.wy = y;
        x += box.w * box.scale + gap;
      }
      wallShelves.push(y);
      y += Math.max(...line.map((b) => b.h * b.scale)) + 0.3;
    }
    const wallDistance = Math.max((wide * 1.1) / (LENS * aspect), y / 0.62 / LENS);
    const wallView = wallDistance * LENS;
    const wallY = y / 2 + wallView * 0.055;
    const heroDistance = 1.9 / (LENS * Math.min(0.64 * aspect, 0.42));

    // The places: one box for each play, on boards below the wall
    const perRow = narrow ? 8 : Math.max(12, ...stays.map((p) => p.boxes.length));
    const [LINE, LABEL] = [1.36, 0.82];
    const placeShelves: { y: number; at: number }[] = [];
    let down = 0;
    for (const place of stays) {
      place.labelY = down - LABEL * 0.62;
      down -= LABEL;
      place.boxes.forEach((box, i) => {
        box.x = (i % perRow) + 0.5 - perRow / 2;
        box.y = down - LINE * (Math.floor(i / perRow) + 1) + 0.12;
      });
      const count = Math.ceil(place.boxes.length / perRow);
      for (let i = 0; i < count; i++) placeShelves.push({ y: down - LINE * (i + 1) + 0.12, at: place.boxes[i * perRow].at });
      down -= LINE * count;
    }
    const placeDistance = Math.max((perRow * 1.18) / (LENS * aspect), -down / 0.66 / LENS);
    // As near below the wall as goes without seeing one from the other
    const placeTop = Math.min(wallY - wallView * 0.5, -0.3 - down / 2 - placeDistance * LENS * 0.53);

    // The people: a shelf each, a few of them in sight at a time
    const inSight = narrow ? 4 : 3;
    const perPerson = narrow ? 8 : 12;
    const seen = Math.min(inSight, persons.length);
    const peopleDistance = Math.max((narrow ? 5.3 : 12.8) / (LENS * aspect), (inSight * PERSON_ROW) / 0.68 / LENS);
    const peopleTop = placeTop + down - 2.4;
    const peopleLeft = length - (narrow ? (peopleDistance * LENS * aspect * 0.93) / 2 : perPerson / 2);
    /** The middle of what is seen when the first `row` rows are past */
    const peopleMiddle = (row: number) => peopleTop - (row + seen / 2) * PERSON_ROW;

    // The two: a shelf above, a shelf below, and between them what they shared
    const n = shared.length;
    const columns = narrow ? (n <= 3 ? n : n <= 6 ? 3 : 4) : n <= 8 ? n : Math.ceil(n / 2);
    const sharedLines = Math.ceil(n / Math.max(1, columns));
    const sharedHeight = sharedLines * SHARED_ROW;
    const pairMiddle = peopleMiddle(persons.length - seen);
    const sharedWidth = ((columns * SHARED_PITCH + 0.3) * (narrow ? 1.08 : 1.22)) / (LENS * aspect);
    const pairFar = Math.max(sharedWidth, peopleDistance * 0.9, (sharedHeight + 2 * PERSON_ROW) / 0.7 / LENS);
    const pairNear = Math.max(sharedWidth, pairFar * 0.55, sharedHeight / 0.62 / LENS);
    const sharedAt = (i: number): [x: number, y: number] => {
      const line = Math.floor(i / columns);
      const inLine = Math.min(columns, n - line * columns);
      return [length + ((i % columns) - (inLine - 1) / 2) * SHARED_PITCH, pairMiddle + sharedHeight / 2 - (line + 1) * SHARED_ROW + 0.1];
    };
    /** Where the shelf of the first and the second stands */
    const pairShelf = [pairMiddle + sharedHeight / 2 + 0.2, pairMiddle - sharedHeight / 2 - PERSON_ROW + 0.1];
    const dayGrid = gridOf(dayBoxes.length, aspect * (narrow ? 0.88 : 0.76), narrow ? 0.3 : 0.32, 0.26);

    return {
      width, height, aspect, narrow, rows, distance, length, cameraX, wide, wallShelves, wallDistance, wallY,
      heroDistance, viewH: heroDistance * LENS, dayGrid,
      inSight, perPerson, peopleDistance, peopleTop, peopleLeft, peopleMiddle, seen,
      columns, sharedLines, sharedAt, pairMiddle, pairFar, pairNear, pairShelf,
      perRow, placeShelves, placeDistance, placeTop, placeY: placeTop + down / 2 + placeDistance * LENS * 0.03,
    };
  };
  let plan = measure();

  const point = new THREE.Vector3();
  /** Puts a word where a point of the scene is on the screen */
  const putWord = (element: HTMLElement, x: number, y: number, z: number) => {
    point.set(x, y, z).project(camera);
    const left = ((point.x + 1) / 2) * plan.width;
    const topEdge = ((1 - point.y) / 2) * plan.height;
    element.style.transform = `translate(${left.toFixed(1)}px, ${topEdge.toFixed(1)}px) translateY(-50%)`;
    return topEdge;
  };

  /** A place on the screen, in heights of the view from its middle, `far` from the camera */
  const onScreen = (x: number, y: number, far: number) =>
    new THREE.Vector3(x * far * LENS, y * far * LENS, -far).applyMatrix4(camera.matrixWorld);
  // When two shelves begin to come together, and when the last shared game has arrived. Far off without a pair
  const start = pair?.from ?? 1e6;
  const met = start + 1.3 + shared.length * 0.1 + 0.9;

  /** How many people's shelves the camera has left behind */
  const rowsPast = (s: number) => {
    const { rows } = people!;
    return (rows.length - plan.seen) * glide(s, rows[plan.seen - 1].at + 0.2, rows.at(-1)!.at + 0.4);
  };

  /** A shelf for each person, and what the two who played together most make of theirs */
  const drawPeople = (s: number, down: number, lookY: number, view: number) => {
    const { perPerson, peopleTop, peopleLeft, pairShelf, sharedAt, sharedLines, columns, length } = plan;
    const wide = perPerson + 0.3;
    const away = wide + view * plan.aspect;
    const near = (y: number) => down > 0.001 && Math.abs(y - lookY) < view * 0.75;
    const boards = personBoards(persons.length + 2);
    /** How far a shelf has moved: [right, up, forward] */
    const shelfAt = (row: number): [number, number, number] => {
      const base = peopleTop - (row + 1) * PERSON_ROW;
      const who = pair ? pair.rows.indexOf(row) : -1;
      // Those the camera has passed make room for the title
      const past = ease(rowsPast(s) - row, 0.05, 0.9);
      if (who < 0) return [-away * Math.max(past, ease(s, start - 0.1 + (row % 3) * 0.08, start + 1)), base, 0];
      const k = ease(s, start + 0.1, start + 1.2);
      return [(who ? away : -away) * ease(s, met - 0.2, met + 0.9) - away * past * (1 - k), mix(base, pairShelf[who], k), Math.sin(Math.PI * k) * 0.8];
    };
    const sizeOf = ({ w, h }: { w: number; h: number }) => Math.min(0.82, 0.92 / w, 1.08 / h);
    const leaves = (index: number) => {
      const i = shared.findIndex((g) => g.index === index);
      return i < 0 ? Infinity : start + 1.3 + i * 0.1;
    };

    persons.forEach((person, row) => {
      const [dx, base, dz] = shelfAt(row);
      const board = boards[row];
      const grown = wide * ease(s, person.at - 0.7, person.at + 0.1);
      board.visible = near(base) && grown > 0.01 && Math.abs(dx) < away * 0.99;
      board.scale.x = Math.max(0.001, grown);
      board.position.set(peopleLeft - 0.15 + grown / 2 + dx, base - THICK / 2, 0.02 + dz);

      const isOfTwo = !!pair?.rows.includes(row);
      person.boxes.forEach((box, i) => {
        const { mesh } = box;
        const k = clamp((s - person.at - i * 0.05 + 0.4) / 0.7);
        mesh.visible = i < perPerson && board.visible && k > 0 && !(isOfTwo && s >= leaves(box.index));
        if (!mesh.visible) return;
        const size = sizeOf(box);
        mesh.position.set(peopleLeft + i + 0.5 + dx, base + (box.h * size) / 2 + (1 - bounce(k)) * 0.8, 0.12 + dz + (1 - k) * 0.5);
        mesh.rotation.set(0, 0, (1 - Math.min(1, k * 1.35)) * (i % 2 ? 0.4 : -0.4));
        mesh.scale.setScalar(Math.max(0.001, size * ease(k, 0, 0.35)));
      });

      const element = personEls[row];
      const last = isOfTwo ? met - 0.2 : Math.min(start, below!.to) - 0.1;
      let shown = near(base) ? ease(s, person.at - 0.4, person.at + 0.2) * (1 - ease(s, last, last + 0.4)) : 0;
      if (shown > 0) {
        const top = putWord(element, peopleLeft, base + PERSON_LABEL, 0.3 + dz);
        // Not through the title
        shown *= clamp((top / plan.height - 0.165) / 0.04);
      }
      element.style.opacity = String(shown);
    });

    // One of the two may have had no shelf until now
    [0, 1].forEach((who) => {
      const board = boards[persons.length + who];
      board.visible = pair?.rows[who] === -1 && s > start && s < met + 0.9 && near(pairShelf[who]);
      if (!board.visible) return;
      const dx = (who ? away : -away) * (1 - ease(s, start + 0.1, start + 1.2) + ease(s, met - 0.2, met + 0.9));
      board.scale.x = wide;
      board.position.set(peopleLeft - 0.15 + wide / 2 + dx, pairShelf[who] - THICK / 2, 0.02);
    });

    sharedBoards(sharedLines).forEach((board, line) => {
      const grown = (columns * SHARED_PITCH + 0.3) * ease(s, start + 0.6 + line * 0.12, start + 1.5 + line * 0.12);
      const y = shared.length ? sharedAt(line * columns)[1] : 0;
      board.visible = line < sharedLines && grown > 0.01 && near(y);
      board.scale.x = Math.max(0.001, grown);
      board.position.set(length, y - THICK / 2, 0.02);
    });
    shared.forEach(({ index, big, w, h, from }, i) => {
      const [x, y] = sharedAt(i);
      const k = ease(s, leaves(index), leaves(index) + 0.9);
      from.forEach((mesh, who) => {
        // Two on the way, one when they have met
        mesh.visible = s >= leaves(index) && near(y) && (who === 0 || k < 0.985);
        if (!mesh.visible) return;
        const row = pair!.rows[who];
        const place = row < 0 ? -1 : persons[row].boxes.findIndex((b) => b.index === index);
        const known = place >= 0 && place < perPerson;
        const size = sizeOf({ w, h });
        const end = big ? Math.min(0.98, 1.02 / w, 1.16 / h) : size * 0.94;
        const arc = Math.sin(Math.PI * k);
        const scale = mix(known ? size : 0, end, k);
        mesh.position.set(
          mix(peopleLeft + (known ? place + 0.5 : perPerson), x, k),
          mix(pairShelf[who], y, k) + (h * scale) / 2,
          0.12 + arc * (1.1 + who * 0.5)
        );
        mesh.rotation.set(0, arc * (who ? 0.6 : -0.6), arc * (who ? -0.15 : 0.15));
        mesh.scale.setScalar(Math.max(0.001, scale));
      });
    });
  };

  const draw = (s: number) => {
    const { aspect, narrow, rows, distance, length, cameraX, wide, wallShelves, wallDistance, wallY } = plan;
    const { heroDistance, viewH, dayGrid, perRow, placeShelves, placeDistance, placeTop, placeY } = plan;
    const centre = length;
    const out = ease(s, wall - 0.4, wall + 4);
    const lit = top ? ease(s, top.from, top.from + 1.6) * (1 - ease(s, top.to - 0.3, top.to + 0.9)) : 0;
    const down = below ? ease(s, below.from - 0.2, below.from + 1.9) * (1 - ease(s, below.to, below.to + 2.6)) : 0;
    const inFront = top ? ease(s, top.from, top.from + 1.6) * (1 - ease(s, top.to - 0.3, top.to + 1)) : 0;

    // Camera and lamp
    const x = cameraX(s);
    const shelfY = ((rows - 1) * ROW) / 2 + 0.5 + (narrow ? 0.06 : 0);
    const side = 0.55 * (1 - out) * ease(s, 2, 5);
    const near = distance * mix(0.84, 1, ease(s, 0, 3.4));
    const far = wallDistance * (1 - 0.05 * ease(s, wall + 3.4, wall + 6.4) - 0.01 * ease(s, film.length - 4, film.length));
    // What is in front goes with the camera
    // Down past the places, along the people, and to the two of them
    let belowY = placeY;
    let belowZ = placeDistance * (1 - 0.03 * (places ? ease(s, places.from + 2.4, places.to) : 0));
    if (people) {
      const row = rowsPast(s);
      const k = places ? ease(s, people.from - 0.2, people.from + 1.6) : 1;
      let middle = plan.peopleMiddle(row);
      let near = plan.peopleDistance;
      if (pair) {
        middle = mix(middle, plan.pairMiddle, ease(s, pair.from, pair.from + 1.2));
        near = mix(near, plan.pairFar, ease(s, pair.from, pair.from + 1.2));
        near = mix(near, plan.pairNear, ease(s, met - 0.1, met + 1.5)) * (1 - 0.03 * ease(s, met + 1.2, pair.to));
      }
      belowY = mix(belowY, middle + near * LENS * 0.03, k);
      belowZ = mix(belowZ, near, k);
    }
    const lookY = mix(mix(shelfY, wallY, out), belowY, down);
    // On the way back up it steps away, and sees them all go by
    const rises = below && s > below.to ? Math.sin(Math.PI * down) : 0;
    const z = (mix(near, far, out) * (1 - down) + belowZ * down) * (1 + 0.75 * rises);
    camera.position.set(mix(x - side * 1.6, centre, out), lookY + Math.sin(s * 0.5) * 0.03, z);
    camera.lookAt(mix(x + side, centre, out), lookY, 0);
    camera.updateMatrixWorld();
    const view = z * LENS;
    lamp.position.set(camera.position.x - view * 0.35, lookY + view * 0.62, view * 1.15);
    lamp.target.position.set(mix(x + side, centre, out), lookY - view * 0.04, 0);
    lamp.shadow.camera.near = view * 0.35;
    lamp.shadow.camera.far = view * 3;
    lamp.shadow.camera.updateProjectionMatrix();
    lamp.intensity = 1.25 * LIGHT * ease(s, 0.2, 2.6);
    sky.intensity = LIGHT * mix(0.1, 0.5, ease(s, 0.4, 3));

    const hidden = lit > 0.999;
    const stepped = fresh ? between(s, fresh.from, fresh.to, 0.9) : 0;
    const gathered = day ? between(s, day.from, day.to - 0.1, 0.9) : 0;
    const recalled = returning ? between(s, returning.from, returning.to - 0.1, 0.8) : 0;
    // The lamp is the sun of that day: over the wall from morning to evening
    if (gathered > 0) {
      const hour = clamp((s - day!.from - 0.4) / (day!.to - day!.from - 1.4));
      lamp.position.x += view * mix(-0.35, 1.05, hour) * gathered;
      lamp.color.copy(LAMP).lerp(hour < 0.5 ? MORNING : EVENING, gathered * Math.abs(hour - 0.5) * 1.6);
    } else lamp.color.copy(LAMP);
    veil.visible = stepped + gathered + recalled > 0.002;
    if (veil.visible) {
      const far = gathered > 0 ? z * 0.72 : z - 0.75;
      veil.position.copy(onScreen(0, 0, far));
      veil.quaternion.copy(camera.quaternion);
      veil.scale.set(far * LENS * aspect * 1.1, far * LENS * 1.1, 1);
      veil.material.opacity = Math.max(stepped * 0.5, gathered * 0.45, recalled * 0.16);
    }

    longBoards(rows).forEach((board, i) => {
      board.visible = i < rows && out < 0.99;
      board.scale.x = length + 14;
      board.position.set(length / 2 - out * out * (60 + length), i * ROW - THICK / 2, 0.02);
    });
    wallBoards(wallShelves.length).forEach((board, i) => {
      const k = ease(s, wall + 0.8 + i * 0.12, wall + 2.6 + i * 0.12);
      board.visible = i < wallShelves.length && k > 0.002;
      board.scale.x = Math.max(0.001, wide * k);
      if (board.visible) board.position.set(centre, wallShelves[i] - THICK / 2, 0.02);
    });
    placeBoards(placeShelves.length).forEach((board, i) => {
      const grown = i < placeShelves.length ? (perRow + 0.2) * ease(s, placeShelves[i].at - 0.9, placeShelves[i].at) : 0;
      board.visible = down > 0.001 && grown > 0.01;
      board.scale.x = Math.max(0.001, grown);
      if (board.visible) board.position.set(centre - (perRow + 0.2 - grown) / 2, placeTop + placeShelves[i].y - THICK / 2, 0.02);
    });

    // The boxes: dropped on the shelf, then over to the wall
    boxes.forEach((box, i) => {
      const { mesh } = box;
      const k = clamp((s - box.land + 0.62) / 0.85);
      mesh.visible = k > 0;
      const turn = i % 2 ? 1 : -1;
      let px = box.x;
      let py = box.y + box.h / 2 + (1 - bounce(k)) * 2.4;
      let pz = 0.12 + (1 - k) * 0.5;
      let scale = ease(k, 0, 0.35);
      let ry = 0;
      let rz = (1 - Math.min(1, k * 1.35)) * 0.5 * turn;
      const leaves = wall - 0.1 + (1 - i / boxes.length) * 1.6;
      const moved = ease(s, leaves, leaves + 2.2);
      if (moved > 0) {
        const arc = Math.sin(Math.PI * moved);
        px = mix(px, box.wx, moved);
        py = mix(py, box.wy + (box.h * box.scale) / 2, moved) + arc * 0.8;
        pz = 0.12 + arc * (2 + (i % 5) * 0.5);
        scale = mix(1, box.scale, moved);
        ry = arc * 0.8 * turn;
        rz = arc * 0.18 * ((i % 3) - 1);
      }
      const nthNew = stepped > 0 ? fresh!.boxes.indexOf(i) : -1;
      if (nthNew >= 0) {
        const late = Math.min(0.14, 1.6 / fresh!.boxes.length) * nthNew;
        const forward = between(s, fresh!.from + 0.3 + late, fresh!.to - 0.1, 0.9);
        pz += 0.95 * forward;
        scale *= 1 + 0.06 * forward;
        newShine[nthNew]((s - fresh!.from - 0.7 - late) / 1.7);
      }
      if (i !== top?.box && hidden) mesh.visible = false;
      if (i === top?.box) {
        const over = inFront > 0.001;
        if (over) {
          px = mix(px, centre, inFront);
          py = mix(py, lookY - viewH * 0.02, inFront);
          pz = mix(pz, z - heroDistance, inFront);
          ry += Math.sin((s - top.from) * 0.7) * 0.32 * inFront - 0.9 * Math.sin(Math.PI * ease(s, top.from, top.from + 2.2));
          rz *= 1 - inFront;
          scale = mix(scale, 1.7, inFront);
        } else if (hidden) mesh.visible = false;
        mesh.renderOrder = over ? 2 : 0;
        mesh.castShadow = !over;
        for (const material of mesh.material) Object.assign(material, { transparent: over, depthTest: !over });
        mesh.material[0].emissiveIntensity = inFront * 0.45;
      }
      mesh.position.set(px, py, pz);
      mesh.rotation.set(0, ry, rz);
      mesh.scale.setScalar(Math.max(0.001, scale));
      if (nthNew < 0) newShine[fresh?.boxes.indexOf(i) ?? -1]?.(0);
      if (old && i === returning!.box) {
        // One step forward, and its colours return with it
        if (recalled > 0) {
          const grown = 1 + 0.32 * recalled;
          mesh.position.z += 1.1 * recalled;
          mesh.position.y += (box.h / 2) * (grown - 1) * mesh.scale.x;
          mesh.scale.multiplyScalar(grown);
        }
        const grey = 1 - ease(s, returning!.from + 0.1, returning!.from + 0.9);
        backShine!((s - returning!.from - 0.1) / 1.4);
        old.visible = mesh.visible && grey > 0.002;
        old.position.copy(mesh.position);
        old.quaternion.copy(mesh.quaternion);
        old.scale.setScalar(mesh.scale.x * 1.012);
        for (const material of old.material) material.opacity = grey;
      }
    });

    // The biggest day: its boxes come together
    dayBoxes.forEach(({ index, copy }, i) => {
      const { mesh: own, w, h } = boxes[index];
      const mesh = copy ?? own;
      const k = day ? between(s, day.from + i * Math.min(0.18, 1.2 / dayBoxes.length), day.to - 0.1, 0.9) : 0;
      if (copy) {
        copy.visible = k > 0.002;
        copy.position.copy(own.position);
        copy.rotation.set(0, 0, 0);
        copy.scale.setScalar(1);
      }
      if (index !== top?.box || inFront <= 0) own.material[0].emissiveIntensity = k * 0.2;
      if (k <= 0) return;
      const [gx, gy] = dayGrid.at(i);
      const far = z * 0.55;
      mesh.position.lerp(onScreen(gx, gy + (narrow ? 0.1 : 0.09), far), k);
      mesh.quaternion.slerp(camera.quaternion, k);
      mesh.scale.setScalar(mix(mesh.scale.x, (dayGrid.size * far * LENS * 0.86) / Math.max(w, h), k));
    });
    if (places) {
      stays.forEach((place, n) => {
        for (const [i, box] of place.boxes.entries()) {
          const k = clamp((s - box.at + 0.62) / 0.85);
          box.mesh.visible = k > 0 && down > 0.001;
          if (!box.mesh.visible) continue;
          const scale = Math.min(0.82, 0.92 / box.w, 1.12 / box.h);
          box.mesh.position.set(centre + box.x, placeTop + box.y + (box.h * scale) / 2 + (1 - bounce(k)) * 0.9, 0.12 + (1 - k) * 0.6);
          box.mesh.rotation.set(0, 0, (1 - Math.min(1, k * 1.35)) * (i % 2 ? 0.5 : -0.5));
          box.mesh.scale.setScalar(Math.max(0.001, scale * ease(k, 0, 0.35)));
        }
        const element = placeEls[n];
        const from = place.boxes[0].at;
        const shown = ease(s, from - 0.2, from + 0.6) * (1 - ease(s, places.to - 0.2, places.to + 0.6));
        element.style.opacity = String(shown);
        if (shown <= 0) return;
        putWord(element, centre - perRow / 2, placeTop + place.labelY, 0.3);
        const landed = place.boxes.filter((b) => s >= b.at).length / place.boxes.length;
        element.lastElementChild!.textContent = counted(Math.max(1, Math.round(landed * place.count)), "play");
      });
    }

    if (people) drawPeople(s, down, lookY, view);

    flow.visible = lit > 0.002;
    const flowZ = z - heroDistance - 2.4;
    const flowView = (z - flowZ) * LENS;
    flow.position.set(centre, camera.position.y, flowZ);
    flow.scale.set(flowView * aspect * 1.04, flowView * 1.04, 1);
    Object.assign(flowMaterial.uniforms.o, { value: lit });
    Object.assign(flowMaterial.uniforms.t, { value: s });
    Object.assign(flowMaterial.uniforms.r, { value: aspect });

    seeds.forEach(([a, b, c], i) =>
      specks.setXYZ(
        i,
        camera.position.x + (((a + s * 0.008) % 1) - 0.5) * view * aspect * 1.2,
        camera.position.y + (((b + s * 0.012 * (0.4 + c)) % 1) - 0.5) * view * 1.1,
        0.8 + c * z * 0.45
      )
    );
    specks.needsUpdate = true;
    // Small on the screen, however near the camera is
    dust.material.size = Math.min(0.06, view * 0.009);
    dust.material.opacity = 0.6 * ease(s, 1, 4) * (1 - lit);

    // Words
    const monthShown = between(s, 3.2, panEnd + 0.2, 0.8);
    monthEl.style.opacity = String(monthShown);
    if (monthShown > 0) {
      const landed = boxes.filter((b) => b.land <= s + 0.1);
      // Months without a new game are only passed at the end
      const reached = landed.at(-1)?.month ?? boxes[0].month;
      const month = s > panEnd - 1.6 ? lastMonth : film.months.find((m) => m.month === reached)!;
      const from = month === lastMonth ? Math.min(panEnd - 1.6, boxes.find((b) => b.month === month.month)?.land ?? Infinity) : boxes.find((b) => b.month === reached)!.land;
      const next = month === lastMonth ? panEnd - 0.4 : (boxes.find((b) => b.month > reached)?.land ?? panEnd - 1.6);
      const k = clamp(moving(from, s) / Math.max(0.2, moving(from, next) - 0.1));
      monthEl.firstElementChild!.textContent = month.name;
      monthEl.lastElementChild!.textContent = `${counted(Math.max(1, Math.round(mix(month.before, month.plays, k))), "play")} so far`;
    }
    film.captions.forEach(({ from, to }, i) => {
      const shown = between(s, from, to);
      const { style } = captionEls[i];
      style.opacity = String(shown);
      const names = captionEls[i].querySelector<HTMLElement>("[data-names]");
      if (names) names.style.opacity = String(ease(s, from + 1.1, from + 1.8));
      style.visibility = shown < 0.01 ? "hidden" : "visible";
      style.transform = `translateY(${((1 - ease(s, from, from + 0.7)) * 14).toFixed(1)}px)`;
    });

    renderer.render(scene, camera);
  };

  return {
    draw,
    resize: () => void (plan = measure()),
    easeOff() {
      if (lowPower) return;
      lowPower = true;
      plan = measure();
    },
    dispose() {
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return;
        object.geometry.dispose();
        for (const material of [object.material].flat()) {
          material.map?.dispose();
          material.dispose();
        }
      });
      flowMaterial.uniforms.c.value.dispose();
      lamp.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
