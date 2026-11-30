/**
 * Recognize Japanese text in a photo.
 * The blob is passed to an in-browser worker and then dropped.
 * Nothing is uploaded and nothing is written to disk or storage.
 * The dictionary is the same jpn.traineddata, gzipped, loaded from /tessdata.
 */
export async function recognizeStationPhoto(file: Blob): Promise<string> {
  const { createWorker, PSM } = await import("tesseract.js");
  const worker = await createWorker("jpn", 1, {
    workerPath: "/tesseract/worker.min.js",
    corePath: "/tesseract/tesseract-core-simd-lstm.wasm.js",
    langPath: "/tessdata",
    gzip: true,
    cacheMethod: "none",
  });
  try {
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      user_defined_dpi: "300",
    });
    const result = await worker.recognize(file);
    return result.data.text ?? "";
  } finally {
    await worker.terminate();
  }
}
