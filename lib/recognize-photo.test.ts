import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recognizeStationPhoto } from "./recognize-photo";
import { applyOcrText } from "./ocr-match";

class LocalWorker {
  static instances: LocalWorker[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  terminate = vi.fn();
  postMessage = vi.fn();
  constructor() { LocalWorker.instances.push(this); }
}

beforeEach(() => { LocalWorker.instances = []; vi.stubGlobal("Worker", LocalWorker); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("local photo OCR lifecycle", () => {
  it("returns the worker match and terminates without a network upload", async () => {
    const onProgress = vi.fn();
    const job = recognizeStationPhoto(new Blob(["image"]), { onProgress });
    await Promise.resolve();
    const worker = LocalWorker.instances[0];
    worker.onmessage?.({ data: { type: "progress", stage: "讀字", percent: 65 } });
    const match = applyOcrText("到着駅: 静岡");
    worker.onmessage?.({ data: { type: "result", match } });
    expect(await job).toEqual(match);
    expect(onProgress).toHaveBeenCalledWith({ stage: "讀字", percent: 65 });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });
  it("rejects already cancelled input without creating a worker", async () => {
    const controller = new AbortController(); controller.abort();
    await expect(recognizeStationPhoto(new Blob(), { signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(LocalWorker.instances).toHaveLength(0);
  });
  it("terminates an active worker immediately on cancellation", async () => {
    const controller = new AbortController();
    const job = recognizeStationPhoto(new Blob(["image"]), { signal: controller.signal });
    const rejection = expect(job).rejects.toMatchObject({ name: "AbortError" });
    controller.abort();
    await rejection;
    expect(LocalWorker.instances[0].terminate).toHaveBeenCalledOnce();
    expect(LocalWorker.instances[0].postMessage).not.toHaveBeenCalled();
  });
  it("terminates stalled loading/recognition after 180 seconds", async () => {
    vi.useFakeTimers();
    const job = recognizeStationPhoto(new Blob(["image"]));
    const rejection = expect(job).rejects.toThrow("辨識超時");
    await vi.advanceTimersByTimeAsync(180_000);
    await rejection;
    expect(LocalWorker.instances[0].terminate).toHaveBeenCalledOnce();
  });
  it("rejects oversize input before creating a worker", async () => {
    await expect(recognizeStationPhoto({ size: 26 * 1024 * 1024 } as Blob)).rejects.toThrow("相片太大");
    expect(LocalWorker.instances).toHaveLength(0);
  });
});
