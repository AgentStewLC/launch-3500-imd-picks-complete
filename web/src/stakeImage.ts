/// <reference types="vite/client" />
import { createWorker, OEM, type Worker } from "tesseract.js";
import workerPath from "tesseract.js/dist/worker.min.js?url";
import corePath from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
import modelPath from "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url";

export async function readSlipImage(file: File, progress: (value: number) => void) {
  const langPath = new URL(".", new URL(modelPath, document.baseURI)).href;
  const worker = await new Promise<Worker>((resolve, reject) => {
    // Tesseract 7 reports some initialization failures only through errorHandler.
    createWorker("eng", OEM.LSTM_ONLY, {
      workerPath, corePath, langPath, workerBlobURL: false,
      errorHandler: reject,
      logger: step => {
        if (step.status === "loading language traineddata") progress(Math.round(step.progress * 20));
        if (step.status === "recognizing text") progress(20 + Math.round(step.progress * 80));
      },
    }).then(resolve, reject);
  });
  try {
    const { data: result } = await worker.recognize(file);
    return result.text.trim();
  } finally {
    await worker.terminate();
  }
}
