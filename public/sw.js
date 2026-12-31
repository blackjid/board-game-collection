// Offline support: keeps the pages someone opened, so they open without a connection.
// With a connection every page still comes from the server. Registered by
// components/OfflineSupport.tsx, in production only.
//
// Saved pages hold private data: they go when somebody signs in or out, or when
// the viewer changes. Pages opened with a share token are never saved.

const VERSION = "v1";
const PAGES = `pages-${VERSION}`; // Documents, and data for the picker and the play form
const ASSETS = `assets-${VERSION}`; // Next's hashed files: they never change
const IMAGES = `images-${VERSION}`;

const MAX_PAGES = 200;
const MAX_ASSETS = 600;
const MAX_IMAGES = 600;
/** A connection this slow counts as none, if there is a saved copy */
const SLOW_MS = 5000;
/** How long a copy made in the background is good enough */
const FRESH_MS = 10 * 60 * 1000;

const SAVED_PAGES = /^\/(|plays|stats|stats\/review|pick|game\/[^/]+|players\/[^/]+|lists\/[^/]+|pick\/lists\/[^/]+|ask(\/[^/]+)?)$/;
/** The picker's games, and what the play form offers */
const SAVED_DATA = /^\/api\/(pick|search|lists\/[^/]+\/pick|plays\/defaults|players|locations|games\/\d+)$/;
/** What the server reads of a page's query. The rest only changes the view */
const SERVER_PARAMS = { "/plays": ["game", "player"], "/stats": ["year"], "/stats/review": ["year"] };
const SESSION_CHANGE = /^\/api\/auth\/(login|logout|register)$/;
const VIEWER_KEY = "/__viewer";
/** What a device keeps on purpose (lib/offline-copy.ts): { pages, images, games, since, savedAt, size, missing } */
const COPY_KEY = "/__copy";

/** Raised when the saved pages are erased: what was being saved is dropped */
let epoch = 0;
/** Last change made from this device: older copies are out of date */
let changedAt = 0;

/** Where a page or its data is kept, or null when it must not be */
function savedKey(url) {
  if (url.origin !== self.location.origin || url.searchParams.has("token")) return null;
  if (!SAVED_PAGES.test(url.pathname) && !SAVED_DATA.test(url.pathname)) return null;
  const params = new URLSearchParams();
  for (const name of SERVER_PARAMS[url.pathname] || []) {
    const value = url.searchParams.get(name);
    if (value) params.set(name, value);
  }
  const query = params.toString();
  return url.pathname + (query && `?${query}`);
}

const pathOf = (request) => {
  const { pathname, search } = new URL(request.url);
  return pathname + search;
};

/** `keep` counts for the limit, but is never deleted */
async function trim(name, max, keep = new Set()) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  // Oldest first
  const others = keys.filter((request) => !keep.has(pathOf(request)));
  for (const request of others.slice(0, Math.max(0, keys.length - max))) await cache.delete(request);
}

async function readCopy() {
  const saved = await (await caches.open(PAGES)).match(COPY_KEY);
  return saved ? saved.json() : null;
}
const writeCopy = async (copy) =>
  (await caches.open(PAGES)).put(COPY_KEY, new Response(JSON.stringify(copy)));

// Quotes and backslashes end the paths inside Next's inline data
const assetPaths = (html) => new Set(html.match(/\/_next\/static\/[^"'\\\s<>()?]+/g));

/** The scripts, styles and fonts a page needs, some loaded before this worker ran */
async function saveAssets(html) {
  const cache = await caches.open(ASSETS);
  await Promise.all(
    [...assetPaths(html)].map(async (path) => {
      if (await cache.match(path)) return;
      const response = await fetch(path);
      if (response.ok) await cache.put(path, response);
    })
  );
  if ((await cache.keys()).length <= MAX_ASSETS) return;
  const pages = await caches.open(PAGES);
  const used = new Set();
  for (const request of await pages.keys()) {
    const page = await pages.match(request);
    for (const path of assetPaths(await page.text())) used.add(path);
  }
  await trim(ASSETS, MAX_ASSETS, used);
}

async function store(key, response, started) {
  const cache = await caches.open(PAGES);
  // Gone, not allowed any more, or sent to the login page
  if (response.type === "opaqueredirect" || response.redirected || [401, 403, 404].includes(response.status)) {
    await cache.delete(key);
    return;
  }
  if (!response.ok) return;

  const body = await response.text();
  if (started !== epoch) return;
  await cache.put(
    key,
    new Response(body, {
      headers: {
        "Content-Type": response.headers.get("Content-Type") || "text/html; charset=utf-8",
        // How the page learns that it is a copy, and from when
        "Server-Timing": `saved;dur=${Date.now()}`,
      },
    })
  );
  if (started !== epoch) {
    await cache.delete(key);
    return;
  }
  if (!key.startsWith("/api/")) await saveAssets(body);
  const kept = [VIEWER_KEY, COPY_KEY, ...((await readCopy())?.pages || [])];
  await trim(PAGES, MAX_PAGES + kept.length, new Set(kept));
}

const savedAt = (response) =>
  Number(/dur=(\d+)/.exec(response.headers.get("Server-Timing") || "")?.[1] || 0);

async function isRecent(key, since) {
  const saved = await (await caches.open(PAGES)).match(key);
  return !!saved && savedAt(saved) > Math.max(changedAt, since);
}

/** Save a page nobody loaded as a document: Next only fetched its data */
async function saveInBackground(key, since = Date.now() - FRESH_MS) {
  if (await isRecent(key, since)) return;
  const started = epoch;
  await store(key, await fetch(key, { credentials: "same-origin" }), started);
}

async function erasePages() {
  epoch += 1;
  await caches.delete(PAGES);
}

/** The server's answer; the saved copy when it fails or takes too long */
async function fromServer(event, key) {
  const started = epoch;
  const url = new URL(event.request.url);
  const network = fetch(event.request);

  // A filtered page is not the one to keep: fetch it as it opens by default
  const exact = key === url.pathname + url.search;
  event.waitUntil(
    network
      .then((response) => (exact ? store(key, response.clone(), started) : saveInBackground(key)))
      .catch(() => {})
  );

  const saved = await (await caches.open(PAGES)).match(key);
  if (!saved) return network;

  let timer;
  const slow = new Promise((resolve) => {
    timer = setTimeout(() => resolve(saved), SLOW_MS);
  });
  try {
    return await Promise.race([network, slow]);
  } catch {
    return saved;
  } finally {
    clearTimeout(timer);
  }
}

async function trimImages() {
  const kept = (await readCopy())?.images || [];
  await trim(IMAGES, MAX_IMAGES + kept.length, new Set(kept));
}

async function cacheFirst(event, name, after) {
  const cache = await caches.open(name);
  const saved = await cache.match(event.request);
  if (saved) return saved;
  const response = await fetch(event.request);
  if (response.ok) {
    const copy = response.clone();
    event.waitUntil(
      cache
        .put(event.request, copy)
        // Listing the cache is slow: not for every image
        .then(() => (after && Math.random() < 0.05 ? after() : undefined))
        .catch(() => {})
    );
  }
  return response;
}

/** For a cover never seen in this size: the same one in another size, else a plain tile */
async function otherCover(url) {
  const cache = await caches.open(IMAGES);
  const source = url.searchParams.get("url");
  for (const width of [640, 256]) {
    const kept = source && (await cache.match(`/_next/image?url=${encodeURIComponent(source)}&w=${width}&q=75`));
    if (kept) return kept;
  }
  const same = (await cache.keys()).find(
    (request) => source && new URL(request.url).searchParams.get("url") === source
  );
  return (
    (same && (await cache.match(same))) ||
    new Response(
      '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" rx="12" fill="#78716c" fill-opacity=".25"/></svg>',
      { headers: { "Content-Type": "image/svg+xml" } }
    )
  );
}

// ----------------------------------------------------------------------------
// The whole collection, for a device that asked for it
// ----------------------------------------------------------------------------

const isFull = (error) => error?.name === "QuotaExceededError";
const isImage = (key) => key.startsWith("/_next/image?");

/** Pages of another viewer go first. In turn: two messages may ask at once */
let viewerCheck = Promise.resolve();
function openedBy(viewer) {
  viewerCheck = viewerCheck
    .catch(() => {})
    .then(async () => {
      const saved = await (await caches.open(PAGES)).match(VIEWER_KEY);
      if (saved && (await saved.text()) !== viewer) await erasePages();
      await (await caches.open(PAGES)).put(VIEWER_KEY, new Response(viewer));
    });
  return viewerCheck;
}

async function deleteKept(keys) {
  const pages = await caches.open(PAGES);
  const images = await caches.open(IMAGES);
  for (const key of keys) await (isImage(key) ? images : pages).delete(key);
}

const COPY = {
  /** What there is */
  copy: () => readCopy(),

  /** This is what to keep. Answers with what is missing, or older than `since` */
  async keep({ viewer, games, pages, images, since }) {
    await openedBy(viewer);
    const old = await readCopy();
    const copy = {
      savedAt: null, size: 0, missing: 0, ...old,
      games,
      since,
      pages: pages.filter((page) => savedKey(new URL(page, self.location.origin)) === page),
      images: images.filter(isImage),
    };
    await writeCopy(copy);
    const wanted = new Set([...copy.pages, ...copy.images]);
    if (old) await deleteKept([...old.pages, ...old.images].filter((key) => !wanted.has(key)));

    const covers = await caches.open(IMAGES);
    const todo = [];
    for (const key of wanted) {
      if (!(isImage(key) ? await covers.match(key) : await isRecent(key, since))) todo.push(key);
    }
    return { todo };
  },

  async "keep-one"({ key }) {
    const copy = await readCopy();
    if (!copy || !(copy.pages.includes(key) || copy.images.includes(key))) return { error: "gone" };
    try {
      if (isImage(key)) {
        const response = await fetch(key);
        if (response.ok) await (await caches.open(IMAGES)).put(key, response);
      } else {
        await saveInBackground(key, copy.since);
      }
    } catch (error) {
      if (isFull(error)) throw error;
      return { error: "network" };
    }
    if (await readCopy()) return {};
    // Switched off or signed out meanwhile
    await deleteKept([key]);
    return { error: "gone" };
  },

  /** All was asked for: note what there is now */
  async kept() {
    const copy = await readCopy();
    if (!copy) return null;
    const pages = await caches.open(PAGES);
    const images = await caches.open(IMAGES);
    copy.size = 0;
    copy.missing = 0;
    for (const key of [...copy.pages, ...copy.images]) {
      const saved = await (isImage(key) ? images : pages).match(key);
      if (saved) copy.size += (await saved.blob()).size;
      else copy.missing += 1;
    }
    if (!(await readCopy())) return null;
    copy.savedAt = Date.now();
    await writeCopy(copy);
    return copy;
  },

  async forget() {
    const copy = await readCopy();
    if (!copy) return null;
    await (await caches.open(PAGES)).delete(COPY_KEY);
    await deleteKept([...copy.pages, ...copy.images]);
    return null;
  },
};

const notSaved = () =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Offline</title><style>
body{margin:0;min-height:100vh;min-height:100svh;display:grid;place-items:center;background:#0c0a09;color:#fafaf9;font:16px/1.5 system-ui,sans-serif;text-align:center}
main{max-width:22rem;padding:1.5rem}h1{margin:0 0 .5rem;font-size:1.5rem;font-weight:600}p{margin:0 0 1.5rem;color:#a8a29e}
a,button{display:block;box-sizing:border-box;width:100%;margin-top:.5rem;padding:.75rem;border:0;border-radius:.5rem;font:inherit;font-weight:500;text-decoration:none;cursor:pointer}
button{background:#fafaf9;color:#0c0a09}a{color:#fafaf9;background:#292524}
</style></head><body><main><h1>You are offline</h1>
<p>This page is not saved on this device. Open it once with a connection to have it here, or keep the whole collection: that is in your profile.</p>
<button onclick="location.reload()">Try again</button><a href="/">Go to your games</a>
</main></body></html>`,
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  const current = [PAGES, ASSETS, IMAGES];
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((name) => !current.includes(name)).map((name) => caches.delete(name)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.method !== "GET") {
    if (request.method === "HEAD" || !url.pathname.startsWith("/api/")) return;
    if (SESSION_CHANGE.test(url.pathname)) {
      event.respondWith(
        fetch(request).then(async (response) => {
          if (response.ok) await erasePages();
          return response;
        })
      );
    } else {
      changedAt = Date.now();
    }
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(event, ASSETS));
    return;
  }
  if (url.pathname === "/_next/image" || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(event, IMAGES, trimImages).catch(() => otherCover(url)));
    return;
  }

  const key = savedKey(url);
  if (request.mode === "navigate") {
    const page = key ? fromServer(event, key) : fetch(request);
    event.respondWith(page.catch(notSaved));
  } else if (key && SAVED_DATA.test(url.pathname)) {
    event.respondWith(fromServer(event, key));
  } else if (key && request.headers.has("rsc") && !request.headers.has("next-router-prefetch")) {
    // Next moves between pages without loading them: keep the page as well.
    // Offline this request fails, and Next then loads the page itself.
    event.waitUntil(saveInBackground(key).catch(() => {}));
  }
});

/** The app opened: { viewer, pages, images }; or something changed: { gone } */
self.addEventListener("message", (event) => {
  const { type, viewer, pages, images } = event.data || {};
  if (Object.hasOwn(COPY, type)) {
    const [port] = event.ports;
    event.waitUntil(
      COPY[type](event.data)
        .catch((error) => {
          if (isFull(error)) return { error: "full" };
          throw error;
        })
        .then((answer) => port.postMessage(answer))
    );
    return;
  }
  if (type === "changed") {
    changedAt = Date.now();
    const { gone } = event.data;
    if (typeof gone === "string") event.waitUntil(caches.open(PAGES).then((cache) => cache.delete(gone)));
    return;
  }
  if (type !== "opened" || !Array.isArray(pages)) return;
  event.waitUntil(
    (async () => {
      await openedBy(viewer);
      // One at a time: whatever the reader does goes first
      for (const page of pages) {
        const key = savedKey(new URL(page, self.location.origin));
        if (key) await saveInBackground(key);
      }
      // Covers the page loaded before this worker ran
      const cache = await caches.open(IMAGES);
      for (const image of images || []) {
        if (new URL(image).pathname !== "/_next/image" || (await cache.match(image))) continue;
        const response = await fetch(image);
        if (response.ok) await cache.put(image, response);
      }
    })().catch(() => {})
  );
});
