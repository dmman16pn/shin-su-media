import { Config } from "@remotion/cli/config";
// Hiệu ứng @remotion/effects (light leak…) cần WebGL khi dựng
Config.setChromiumOpenGlRenderer("angle");
