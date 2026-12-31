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
/** A box dropped on wood */
const bounce = (k: number) =>
  k < 0.62 ? (k / 0.62) ** 2
  : k < 0.86 ? 1 - 0.07 * (1 - ((k - 0.74) / 0.12) ** 2)
  : k < 1 ? 1 - 0.018 * (1 - ((k - 0.93) / 0.07) ** 2)
  : 1;
/** Colours as they were mixed for this light, not as sRGB */
const paint = (hex: string) => new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);

const FLOW = `varying vec2 v;uniform sampler2D c,d;uniform float t,r,o,m;
vec3 soft(vec2 u){vec3 s=vec3(0.);for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){vec2 p=clamp(u+vec2(float(i),float(j))*.12,.03,.97);s+=mix(texture2D(c,p).rgb,texture2D(d,p).rgb,m);}return s/9.;}
float n(vec2 q){return sin(q.x+sin(q.y*1.3+t*.42))*.5+sin(q.y*.9-t*.34+sin(q.x*1.1-t*.26))*.5;}
void main(){vec2 q=vec2(v.x*r,v.y)*3.;float a=n(q),b=n(q.yx*1.2+3.1+a);vec3 col=soft(v+vec2(a,b)*.17);
float g=dot(col,vec3(.3,.59,.11));col=mix(vec3(g),col,1.15);float light=pow(1.-abs(sin(q.x*1.1+q.y*.6+a*1.9+t*.24)),3.);
col+=col*light*.14;col*=.7-.4*length(v-.5);col=mix(col,vec3(.17,.12,.09),.3);gl_FragColor=vec4(col,o);}`;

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
 * [data-person] and [data-place], each in the order of the script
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
  const lamp = new THREE.SpotLight(paint("#ffdcae"), 0, 0, 0.62, 0.9, 0);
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
  const lightBox = film.top?.box ?? film.people?.rows[0].box ?? 0;
  // Two people have a light of their own
  const pairLight = film.pair?.boxes.find((box) => box !== lightBox) ?? lightBox;
  const flowMaterial = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      c: { value: colours(lightBox) }, d: { value: colours(pairLight) },
      t: { value: 0 }, r: { value: 1 }, o: { value: 0 }, m: { value: 0 },
    },
    vertexShader: "varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: FLOW,
  });
  const flow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flowMaterial);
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

  /** Another of the same box; `front` ones are drawn over everything */
  const copyOf = (index: number, front: boolean) => {
    const { mesh: { geometry, material } } = boxes[index];
    const mesh: Mesh = new THREE.Mesh(geometry, front ? material.map((m) => m.clone()) : material);
    mesh.visible = false;
    if (front) {
      mesh.renderOrder = 3;
      for (const m of mesh.material) Object.assign(m, { transparent: true, depthTest: false });
      mesh.material[0].emissiveIntensity = 0.45;
    } else mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const guests = (film.people?.rows ?? []).map((row) => copyOf(row.box, true));
  const shared = (film.pair?.boxes ?? []).map((index) => ({ mesh: copyOf(index, true), w: boxes[index].w, h: boxes[index].h }));
  const placeCount = Math.max(20, (film.places?.rows ?? []).reduce((sum, row) => sum + row.boxes.length, 0));
  let nth = 0;
  const stays = (film.places?.rows ?? []).map((row) => ({
    count: row.count,
    boxes: row.boxes.map((index): PlaceBox => ({
      mesh: copyOf(index, false),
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
  const personEls = all("person");
  const placeEls = all("place");
  const [monthEl] = all("month");

  const { day, wall, light, top, people, pair, places } = film;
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

    // The games two shared: the grid with the largest boxes
    const [viewH, viewW] = [heroDistance * LENS, heroDistance * LENS * aspect];
    const cellWith = (columns: number) => Math.min((viewW * 0.84) / columns, (viewH * (narrow ? 0.54 : 0.47)) / Math.ceil(shared.length / columns), viewH * 0.36);
    const columns = shared.reduce((best, _, i) => (cellWith(i + 1) > cellWith(best) + 1e-6 ? i + 1 : best), 1);

    return {
      width, height, aspect, narrow, rows, distance, length, cameraX, wide, wallShelves, wallDistance, wallY,
      heroDistance, viewH, viewW, columns, cell: cellWith(columns),
      perRow, placeShelves, placeDistance, placeTop, placeY: placeTop + down / 2 + placeDistance * LENS * 0.03,
    };
  };
  let plan = measure();

  const point = new THREE.Vector3();
  /** Puts a word where a point of the scene is on the screen */
  const putWord = (element: HTMLElement, x: number, y: number, z: number, right = 0) => {
    point.set(x, y, z).project(camera);
    const left = ((point.x + 1) / 2) * plan.width + right;
    const topEdge = ((1 - point.y) / 2) * plan.height;
    element.style.transform = `translate(${left.toFixed(1)}px, ${topEdge.toFixed(1)}px) translateY(-50%)`;
  };

  // Whose favourite the most played game is: it goes on to them
  const met = top && people ? people.rows.findIndex((row) => row.box === top.box) : -1;
  const meet = people ? people.from + 0.1 + Math.max(0, met) * 0.14 : 0;

  const draw = (s: number) => {
    const { aspect, narrow, rows, distance, length, cameraX, wide, wallShelves, wallDistance, wallY } = plan;
    const { heroDistance, viewH, viewW, columns: across, cell, perRow, placeShelves, placeDistance, placeTop, placeY } = plan;
    const centre = length;
    const out = ease(s, wall - 0.4, wall + 4);
    const lit = light ? ease(s, light.from, light.from + 1.8) * (1 - ease(s, light.to, light.to + 1.4)) : 0;
    // Back up at once where the light hides it
    const leave = !places ? 0 : light ? Number(s >= light.from + 1.8) : ease(s, places.to, places.to + 2);
    const down = places ? ease(s, places.from - 0.2, places.from + 1.9) * (1 - leave) : 0;
    const inFront = !top ? 0
      : met >= 0 ? (s < meet ? ease(s, top.from, top.from + 1.8) : 0)
      : ease(s, top.from, top.from + 1.8) * (1 - ease(s, top.to, top.to + 1.2));

    // Camera and lamp
    const x = cameraX(s);
    const shelfY = ((rows - 1) * ROW) / 2 + 0.5 + (narrow ? 0.06 : 0);
    const side = 0.55 * (1 - out) * ease(s, 2, 5);
    const near = distance * mix(0.84, 1, ease(s, 0, 3.4));
    const far = wallDistance * (1 - 0.05 * ease(s, wall + 3.4, wall + 6.4) - 0.01 * ease(s, film.length - 4, film.length));
    // What is in front goes with the camera
    const lookY = mix(mix(shelfY, wallY, out), placeY, down);
    const z = mix(near, far, out) * (1 - down) + placeDistance * (1 - 0.03 * (places ? ease(s, places.from + 2.4, places.to) : 0)) * down;
    camera.position.set(mix(x - side * 1.6, centre, out), lookY + Math.sin(s * 0.5) * 0.03, z);
    camera.lookAt(mix(x + side, centre, out), lookY, 0);
    const view = z * LENS;
    lamp.position.set(camera.position.x - view * 0.35, lookY + view * 0.62, view * 1.15);
    lamp.target.position.set(mix(x + side, centre, out), lookY - view * 0.04, 0);
    lamp.shadow.camera.near = view * 0.35;
    lamp.shadow.camera.far = view * 3;
    lamp.shadow.camera.updateProjectionMatrix();
    lamp.intensity = 1.25 * LIGHT * ease(s, 0.2, 2.6);
    sky.intensity = LIGHT * mix(0.1, 0.5, ease(s, 0.4, 3));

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
      const nthHop = day ? day.hops.indexOf(i) : -1;
      const hop = nthHop >= 0 ? Math.sin(Math.PI * clamp((s - day!.from - 0.9 - nthHop * 0.28) / 0.5)) : 0;
      let px = box.x;
      let py = box.y + box.h / 2 + (1 - bounce(k)) * 2.4 + hop * 0.42;
      let pz = 0.12 + (1 - k) * 0.5;
      let scale = ease(k, 0, 0.35);
      let ry = 0;
      let rz = (1 - Math.min(1, k * 1.35)) * 0.5 * turn + hop * 0.06 * turn;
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
      if (i === top?.box) {
        const over = inFront > 0.001;
        if (over) {
          px = mix(px, centre, inFront);
          py = mix(py, lookY - viewH * 0.02, inFront);
          pz = mix(pz, z - heroDistance, inFront);
          ry += Math.sin((s - top.from) * 0.7) * 0.32 * inFront - 0.9 * Math.sin(Math.PI * ease(s, top.from, top.from + 2.2));
          rz *= 1 - inFront;
          scale = mix(scale, 1.7, inFront);
        }
        mesh.renderOrder = over ? 2 : 0;
        mesh.castShadow = !over;
        for (const material of mesh.material) Object.assign(material, { transparent: over, depthTest: !over });
        mesh.material[0].emissiveIntensity = inFront * 0.45;
      }
      mesh.position.set(px, py, pz);
      mesh.rotation.set(0, ry, rz);
      mesh.scale.setScalar(Math.max(0.001, scale));
    });

    // People: each one with a favourite game
    if (people) {
      const columns = narrow || people.rows.length < 4 ? 1 : 2;
      const each = Math.ceil(people.rows.length / columns);
      const size = Math.min(viewH * (narrow ? 0.056 : 0.1), viewW * 0.16);
      const gone = 1 - ease(s, people.to - 0.6, people.to);
      const front = z - heroDistance;
      guests.forEach((mesh, i) => {
        const from = people.from + 0.1 + i * 0.14;
        const k = ease(s, from, from + 1.5);
        const hero = i === met;
        mesh.visible = s >= from && gone > 0.002;
        personEls[i].style.opacity = String(ease(s, from + 1, from + 1.7) * gone);
        if (!mesh.visible) return;
        const column = Math.floor(i / each);
        const row = i % each;
        const between2 = Math.min(viewW * 0.43, viewH * 0.62);
        const tx = narrow ? centre - viewW * 0.365 : columns === 1 ? centre - between2 * 0.4 : centre + (column - 1) * between2 + between2 * 0.12;
        const ty = lookY + viewH * (narrow ? 0.27 - row * (0.62 / Math.max(5, each)) : 0.2 - row * 0.145);
        mesh.position.set(
          mix(hero ? centre : tx - viewW * 0.1, tx, k),
          mix(hero ? lookY - viewH * 0.02 : ty, ty, k),
          front
        );
        const sway = hero ? Math.sin((s - top!.from) * 0.7) * 0.32 * (1 - k) : 0;
        mesh.rotation.set(0, sway + Math.sin(s * 0.9 + i) * 0.14 * k, 0);
        mesh.scale.setScalar(mix(hero ? 1.7 : size, size, k));
        for (const material of mesh.material) material.opacity = gone * (hero ? 1 : k);
        putWord(personEls[i], tx, ty, front, (size / viewH) * plan.height * 0.62 + 16);
      });
    }

    // Two of them: the games they shared are dealt from both sides
    if (pair) {
      const gone = 1 - ease(s, pair.to - 0.6, pair.to);
      const lines = Math.ceil(shared.length / across);
      shared.forEach(({ mesh, w, h }, i) => {
        const from = pair.from + 0.5 + i * 0.13;
        const k = ease(s, from, from + 1.1);
        mesh.visible = k > 0 && gone > 0.002;
        if (!mesh.visible) return;
        const line = Math.floor(i / across);
        const inLine = Math.min(across, shared.length - line * across);
        const turn = i % 2 ? 1 : -1;
        mesh.position.set(
          centre + ((i % across) - (inLine - 1) / 2) * cell + (1 - k) * viewW * 0.3 * turn,
          lookY + viewH * (narrow ? -0.01 : -0.015) + ((lines - 1) / 2 - line) * cell,
          z - heroDistance
        );
        mesh.rotation.set(0, (1 - k) * turn + Math.sin(s * 0.9 + i) * 0.1, 0);
        mesh.scale.setScalar((cell * 0.84) / Math.max(w, h));
        for (const material of mesh.material) material.opacity = k * gone;
      });
    }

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

    flow.visible = lit > 0.002;
    const flowZ = z - heroDistance - 2.4;
    const flowView = (z - flowZ) * LENS;
    flow.position.set(centre, camera.position.y, flowZ);
    flow.scale.set(flowView * aspect * 1.04, flowView * 1.04, 1);
    Object.assign(flowMaterial.uniforms.o, { value: lit });
    Object.assign(flowMaterial.uniforms.t, { value: s });
    Object.assign(flowMaterial.uniforms.m, { value: pair ? ease(s, pair.from - 0.5, pair.from + 1.4) : 0 });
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
      const k = clamp((s - from) / Math.max(0.2, next - from - 0.1));
      monthEl.firstElementChild!.textContent = month.name;
      monthEl.lastElementChild!.textContent = `${counted(Math.max(1, Math.round(mix(month.before, month.plays, k))), "play")} so far`;
    }
    film.captions.forEach(({ from, to }, i) => {
      const shown = between(s, from, to);
      const { style } = captionEls[i];
      style.opacity = String(shown);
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
      flowMaterial.uniforms.d.value.dispose();
      lamp.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
