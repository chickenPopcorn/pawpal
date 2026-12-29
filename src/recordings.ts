import { pianoInstrument } from "./piano";

/**
 * The piano recordings a browser has downloaded, kept between visits. The
 * browser's own cache drops them each time the site is published, as GitHub
 * Pages then sends every file a new ETag. These stay until the recordings
 * change, and with them the revision in the cache's name.
 */
const CACHE_PREFIX = "piano-recordings-";
const CACHE_NAME = CACHE_PREFIX + pianoInstrument.revision;

export interface Recording {
  /** The FLAC file. Decoding it empties this buffer. */
  bytes: ArrayBuffer;
  /** Keep it for the next visit, once it has decoded. */
  keep(): void;
  /** Download it again next time: the kept copy does not decode. */
  forget(): void;
}

let opened: Promise<Cache | undefined> | undefined;

/** The kept recordings, or nothing where the browser cannot keep any. */
function keptRecordings() {
  return (opened ??= (async () => {
    try {
      const names = await caches.keys();
      for (const name of names)
        if (name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
          await caches.delete(name);
      return await caches.open(CACHE_NAME);
    } catch {
      // Private windows and plain http pages may not have a Cache Storage.
      return undefined;
    }
  })());
}

/** Read a recording from the kept ones, or download it. */
export async function readRecording(
  file: string,
  signal: AbortSignal,
): Promise<Recording> {
  // The revision keeps an earlier version out of the browser's own cache.
  const url = `${import.meta.env.BASE_URL}audio/accurate-salamander/${file}?v=${pianoInstrument.revision}`;
  const cache =
    typeof caches === "undefined" ? undefined : await keptRecordings();
  if (cache) {
    const bytes = await cache
      .match(url)
      .then((kept) => kept?.arrayBuffer())
      .catch(() => undefined);
    signal.throwIfAborted();
    if (bytes)
      return {
        bytes,
        keep() {},
        forget: () => void cache.delete(url).catch(() => {}),
      };
  }
  const response = await fetch(url, { signal });
  signal.throwIfAborted();
  if (!response.ok) throw new Error(`Piano sample: ${response.status}`);
  const bytes = await response.arrayBuffer();
  signal.throwIfAborted();
  const copy = cache && new Response(bytes);
  return {
    bytes,
    // A full disk only means downloading it again on the next visit.
    keep: () => void (copy && cache.put(url, copy).catch(() => {})),
    forget() {},
  };
}
