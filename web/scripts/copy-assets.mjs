import { cpSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const wasmSrc = resolve(root, "node_modules/@mediapipe/tasks-vision/wasm");
const wasmDst = resolve(root, "public/wasm");
const modelSrc = resolve(root, "../.spike/models/pose_landmarker_lite.task");
const modelDst = resolve(root, "public/models/pose_landmarker_lite.task");

if (!existsSync(wasmSrc)) {
  console.error("missing @mediapipe/tasks-vision wasm; run npm install first");
  process.exit(1);
}
mkdirSync(wasmDst, { recursive: true });
cpSync(wasmSrc, wasmDst, { recursive: true });
console.log("wasm ->", wasmDst);

if (!existsSync(modelSrc)) {
  console.error("missing model at", modelSrc, "- copy pose_landmarker_lite.task there first");
  process.exit(1);
}
mkdirSync(dirname(modelDst), { recursive: true });
copyFileSync(modelSrc, modelDst);
console.log("model ->", modelDst);