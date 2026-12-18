// KHỐI / BỘ ÁP DỤNG CHUNG của Video Kit Studio (ngăn B, 11/11/2026).
// - anim.ts   : hoạt ảnh VÀO / RA / LẶP cho mọi lớp (trường `ani`)
// - adjust.tsx: nhiệt màu / sắc độ / độ nét / xoay màu (`adj`), lật (`flipX/flipY`), kiểu chữ chung (`ts`)
// Cả hai được src/transform.tsx (LayerFrame — lớp bọc mọi lớp trong Video.tsx) áp sẵn => KHÔNG cần sửa Video.tsx/REGISTRY.
// STUDIO_REGISTRY: chỗ để khối render MỚI (type mới) của Studio — người điều phối nối `...STUDIO_REGISTRY` vào REGISTRY ở src/Video.tsx.
import type React from "react";
export * from "./anim";
export * from "./adjust";
export const STUDIO_REGISTRY: Record<string, React.FC<any>> = {};
