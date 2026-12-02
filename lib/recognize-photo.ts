import type { OcrMatch } from "./ocr-match";

export type OcrProgress = { stage: string; percent: number };
export type RecognizeOptions = {
  signal?: AbortSignal;
  onProgress?: (progress: OcrProgress) => void;
};

/** Photos are transferred only to a local worker, never fetched/uploaded or persisted. */
export async function recognizeStationPhoto(file: Blob, options: RecognizeOptions = {}): Promise<OcrMatch> {
  if (file.size > 25 * 1024 * 1024) throw new Error("相片太大，請選擇 25 MB 以下的圖片。相片沒有上傳。");
  if (options.signal?.aborted) throw new DOMException("已取消辨識", "AbortError");
  const worker = new Worker(new URL("./ocr.worker.ts", import.meta.url), { type: "module" });
  try {
    return await new Promise<OcrMatch>((resolve, reject) => {
      let settled = false;
      const finish = (error: Error | null, match?: OcrMatch) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        options.signal?.removeEventListener("abort", abort);
        if (error) reject(error); else if (match) resolve(match);
      };
      const abort = () => finish(new DOMException("已取消辨識", "AbortError"));
      const timer = setTimeout(() => finish(new Error("辨識超時，已停止。請保持分頁開著、檢查網絡，或直接輸入目的站。相片沒有上傳。")), 180_000);
      options.signal?.addEventListener("abort", abort, { once: true });
      worker.onmessage = ({ data }) => {
        if (settled) return;
        if (data.type === "progress") options.onProgress?.({ stage: data.stage, percent: data.percent });
        else if (data.type === "result") finish(null, data.match);
        else if (data.type === "error") finish(new Error(`辨識未能完成：${data.message}。相片沒有上傳，可直接輸入目的站。`));
      };
      worker.onerror = () => finish(new Error("本機辨識引擎未能啟動。請重新整理後再試，或直接輸入目的站。相片沒有上傳。"));
      if (options.signal?.aborted) abort();
      void file.arrayBuffer().then((bytes) => {
        if (!settled) worker.postMessage(bytes, [bytes]);
      }).catch(() => finish(new Error("未能讀取圖片，請試 JPG、PNG 或 WebP。相片沒有上傳。")));
    });
  } finally {
    worker.terminate();
  }
}
