// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — điểm nhập riêng để render thử khối AVS:
// npx remotion still src/avs/test-index.ts AvsTest out.png --frame N --props=projects/zz-avs-blocks/edit.json --public-dir=projects/zz-avs-blocks
import { registerRoot } from "remotion";
import { TestRoot } from "./TestRoot";
registerRoot(TestRoot);
