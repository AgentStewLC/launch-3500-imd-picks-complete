/// <reference types="vite/client" />
import { createWorker, OEM } from "tesseract.js";
import workerPath from "tesseract.js/dist/worker.min.js?url";
import corePath from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
import modelPath from "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url";

export async function readSlipImage(file: File, progress: (value: number) => void) {
  const model = await fetch(modelPath);
  if (!model.ok) throw new Error("Unable to load text recognition");
  const data = new Uint8Array(await model.arrayBuffer());
  const worker = await createWorker([{ code: "eng", data }], OEM.LSTM_ONLY, {
    workerPath, corePath, workerBlobURL: false,
    logger: step => { if (step.status === "recognizing text") progress(Math.round(step.progress * 100)); },
  });
  try {
    const { data: result } = await worker.recognize(file);
    return result.text.trim();
  } finally {
    await worker.terminate();
  }
}
