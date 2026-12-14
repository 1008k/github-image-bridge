import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "image-response-probe",
    compatibilityDate: "2026-10-01",
    entrypoint: "worker.js",
    workersDev: true,
  },
});
