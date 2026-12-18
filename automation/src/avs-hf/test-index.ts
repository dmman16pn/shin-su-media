// Điểm vào riêng để test khối HyperFrames (không đụng src/index.ts): npx remotion still src/avs-hf/test-index.ts HfTest ...
import { registerRoot } from "remotion";
import { TestRoot } from "./TestRoot";
registerRoot(TestRoot);
