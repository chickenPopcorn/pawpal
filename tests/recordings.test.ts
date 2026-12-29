import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pianoInstrument } from "../src/piano";

const NAME = `piano-recordings-${pianoInstrument.revision}`;
const FILE = "060_C4v08.flac";
const URL = `/audio/accurate-salamander/${FILE}?v=${pianoInstrument.revision}`;
const signal = () => new AbortController().signal;

/** A browser's Cache Storage, holding what the app keeps in it. */
function browserStorage(names: string[] = []) {
  const stored = new Map(
    names.map((name) => [name, new Map<string, Uint8Array>()]),
  );
  const open = (name: string) => {
    const files = stored.get(name) ?? new Map<string, Uint8Array>();
    stored.set(name, files);
    return {
      match: vi.fn(async (url: string) => {
        const bytes = files.get(url);
        return bytes && new Response(bytes.slice());
      }),
      put: vi.fn(async (url: string, response: Response) => {
        files.set(url, new Uint8Array(await response.arrayBuffer()));
      }),
      delete: vi.fn(async (url: string) => files.delete(url)),
    };
  };
  return {
    stored,
    caches: {
      keys: vi.fn(async () => [...stored.keys()]),
      open: vi.fn(async (name: string) => open(name)),
      delete: vi.fn(async (name: string) => stored.delete(name)),
    },
  };
}
const download = (...bytes: number[]) =>
  vi.fn(async (_url: string, _options: RequestInit) => {
    return new Response(new Uint8Array(bytes));
  });
/** The module as a newly opened page runs it. */
async function openPage() {
  vi.resetModules();
  return (await import("../src/recordings")).readRecording;
}
const settled = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe("piano recordings kept between visits", () => {
  it("downloads a recording once, however often the page opens", async () => {
    const { caches, stored } = browserStorage();
    const fetcher = download(1, 2, 3);
    vi.stubGlobal("caches", caches);
    vi.stubGlobal("fetch", fetcher);
    const first = await (await openPage())(FILE, signal());
    // Decoding empties the buffer before the recording is kept.
    structuredClone(first.bytes, { transfer: [first.bytes] });
    expect(first.bytes.byteLength).toBe(0);
    first.keep();
    await settled();
    expect([...stored.get(NAME)!.keys()]).toEqual([URL]);

    const second = await (await openPage())(FILE, signal());
    expect([...new Uint8Array(second.bytes)]).toEqual([1, 2, 3]);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher.mock.calls[0][0]).toBe(URL);
  });

  it("does not keep a recording that never decoded", async () => {
    const { caches, stored } = browserStorage();
    vi.stubGlobal("caches", caches);
    vi.stubGlobal("fetch", download(1));
    const recording = await (await openPage())(FILE, signal());
    recording.forget();
    await settled();
    expect(stored.get(NAME)!.size).toBe(0);
  });

  it("downloads again after a kept copy fails to decode", async () => {
    const { caches, stored } = browserStorage([NAME]);
    stored.get(NAME)!.set(URL, new Uint8Array([9]));
    const fetcher = download(1);
    vi.stubGlobal("caches", caches);
    vi.stubGlobal("fetch", fetcher);
    const readRecording = await openPage();
    (await readRecording(FILE, signal())).forget();
    await settled();
    expect(fetcher).not.toHaveBeenCalled();
    const again = await readRecording(FILE, signal());
    expect([...new Uint8Array(again.bytes)]).toEqual([1]);
  });

  it("removes earlier revisions, and nothing else the site keeps", async () => {
    const { caches, stored } = browserStorage([
      "piano-recordings-older",
      "another-cache",
    ]);
    vi.stubGlobal("caches", caches);
    vi.stubGlobal("fetch", download(1));
    await (
      await openPage()
    )(FILE, signal());
    expect([...stored.keys()].sort()).toEqual(["another-cache", NAME].sort());
  });

  it("still downloads where the browser keeps nothing", async () => {
    const refuse = async () => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    };
    const { caches } = browserStorage();
    const full = {
      ...caches,
      open: async () => ({
        match: async () => undefined,
        put: refuse,
        delete: refuse,
      }),
    };
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    for (const storage of [
      undefined,
      { keys: refuse, open: refuse, delete: refuse },
      full,
    ]) {
      vi.stubGlobal("caches", storage);
      vi.stubGlobal("fetch", download(1, 2));
      const recording = await (await openPage())(FILE, signal());
      expect([...new Uint8Array(recording.bytes)]).toEqual([1, 2]);
      recording.keep();
      await settled();
    }
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });

  it("keeps no failed download, and stops when the load is cancelled", async () => {
    const { caches, stored } = browserStorage([NAME]);
    vi.stubGlobal("caches", caches);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Not found", { status: 404 })),
    );
    const readRecording = await openPage();
    await expect(readRecording(FILE, signal())).rejects.toThrow(
      "Piano sample: 404",
    );
    expect(stored.get(NAME)!.size).toBe(0);

    const fetcher = download(1);
    vi.stubGlobal("fetch", fetcher);
    await expect(readRecording(FILE, AbortSignal.abort())).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
