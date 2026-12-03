import * as ort from "onnxruntime-web";
import { PaddleOcrService } from "ppu-paddle-ocr/web";
import { interpretTicketDocument } from "./ocr-layout";

// Single-thread WASM works without cross-origin isolation and leaves the UI responsive.
ort.env.wasm.wasmPaths = "/ort/";
ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;

function progress(stage: string, percent: number) {
  self.postMessage({ type: "progress", stage, percent });
}

self.onmessage = async ({ data }: MessageEvent<ArrayBuffer>) => {
  try {
    progress("載入本機辨識模型。首次約需下載 34 MB；相片不會上傳。", 5);
    const sources = [
      "/ocr-v5/PP-OCRv5_mobile_det_infer.onnx",
      "/ocr-v5/PP-OCRv5_mobile_rec_infer.onnx",
      "/ocr-v5/ppocrv5_dict.txt",
    ];
    const buffers: ArrayBuffer[] = [];
    for (let i = 0; i < sources.length; i++) {
      const response = await fetch(sources[i]);
      if (!response.ok) throw new Error("辨識模型未能載入，請檢查網絡後再試。相片沒有上傳。");
      buffers.push(await response.arrayBuffer());
      progress("正在載入本機日文模型。相片沒有上傳。", [20, 48, 50][i]);
    }
    const service = new PaddleOcrService({
      model: { detection: buffers[0], recognition: buffers[1], charactersDictionary: buffers[2] },
      session: { executionProviders: ["wasm"] },
      processing: { engine: "canvas-native" },
      recognition: { strategy: "per-box", recBatchSize: 1, minimumConfidence: 0, charactersDictionary: [] },
    });
    progress("啟動本機辨識引擎，首次可能較慢。", 55);
    await service.initialize();
    progress("正在放大票面文字並讀取日文。請保持這個分頁開著。", 65);
    const bitmap = await createImageBitmap(new Blob([data]));
    const scale = Math.max(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("未能準備票面影像，請再試一張。");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const result = await service.recognize(canvas);
    progress("文字讀取完成，正在核對票面欄位。", 98);
    self.postMessage({ type: "result", match: interpretTicketDocument(result), result });
  } catch (error) {
    self.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
