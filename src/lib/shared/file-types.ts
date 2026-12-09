/**
 * Allow-list of sellable file types. The server decides Content-Type from this
 * table (never from the browser). After upload, magic bytes are sniffed: known
 * executables are rejected, and formats with a reliable signature must match
 * their extension (e.g. a ".pdf" that is really a ZIP is rejected).
 */
export type FileKind = "document" | "image" | "audio" | "video" | "archive" | "3d" | "font" | "preset" | "project" | "code";

interface TypeInfo {
  mime: string;
  kind: FileKind;
  /** file-type `ext` values accepted for this extension; undefined = no reliable signature */
  sniff?: string[];
}

const ZIP = ["zip"];
export const ALLOWED_TYPES: Record<string, TypeInfo> = {
  pdf: { mime: "application/pdf", kind: "document", sniff: ["pdf"] },
  epub: { mime: "application/epub+zip", kind: "document", sniff: ["epub", "zip"] },
  txt: { mime: "text/plain", kind: "document" },
  md: { mime: "text/markdown", kind: "document" },
  csv: { mime: "text/csv", kind: "document" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", kind: "document", sniff: ["docx", "zip"] },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", kind: "document", sniff: ["xlsx", "zip"] },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", kind: "document", sniff: ["pptx", "zip"] },
  png: { mime: "image/png", kind: "image", sniff: ["png", "apng"] },
  jpg: { mime: "image/jpeg", kind: "image", sniff: ["jpg"] },
  jpeg: { mime: "image/jpeg", kind: "image", sniff: ["jpg"] },
  webp: { mime: "image/webp", kind: "image", sniff: ["webp"] },
  gif: { mime: "image/gif", kind: "image", sniff: ["gif"] },
  svg: { mime: "image/svg+xml", kind: "image" },
  psd: { mime: "image/vnd.adobe.photoshop", kind: "image", sniff: ["psd"] },
  ai: { mime: "application/postscript", kind: "image" },
  exr: { mime: "image/x-exr", kind: "image", sniff: ["exr"] },
  hdr: { mime: "image/vnd.radiance", kind: "image" },
  mp3: { mime: "audio/mpeg", kind: "audio", sniff: ["mp3"] },
  wav: { mime: "audio/wav", kind: "audio", sniff: ["wav"] },
  flac: { mime: "audio/flac", kind: "audio", sniff: ["flac"] },
  m4a: { mime: "audio/mp4", kind: "audio", sniff: ["m4a", "mp4"] },
  mp4: { mime: "video/mp4", kind: "video", sniff: ["mp4", "m4v", "mov"] },
  mov: { mime: "video/quicktime", kind: "video", sniff: ["mov", "mp4"] },
  webm: { mime: "video/webm", kind: "video", sniff: ["webm", "mkv"] },
  zip: { mime: "application/zip", kind: "archive", sniff: ZIP },
  rar: { mime: "application/vnd.rar", kind: "archive", sniff: ["rar"] },
  "7z": { mime: "application/x-7z-compressed", kind: "archive", sniff: ["7z"] },
  glb: { mime: "model/gltf-binary", kind: "3d", sniff: ["glb"] },
  gltf: { mime: "model/gltf+json", kind: "3d" },
  obj: { mime: "model/obj", kind: "3d" },
  fbx: { mime: "application/octet-stream", kind: "3d" },
  stl: { mime: "model/stl", kind: "3d" },
  blend: { mime: "application/octet-stream", kind: "3d", sniff: ["blend"] },
  usdz: { mime: "model/vnd.usdz+zip", kind: "3d", sniff: ZIP },
  c4d: { mime: "application/octet-stream", kind: "3d" },
  ttf: { mime: "font/ttf", kind: "font", sniff: ["ttf"] },
  otf: { mime: "font/otf", kind: "font", sniff: ["otf"] },
  woff2: { mime: "font/woff2", kind: "font", sniff: ["woff2"] },
  cube: { mime: "text/plain", kind: "preset" },
  xmp: { mime: "application/rdf+xml", kind: "preset" },
  lrtemplate: { mime: "text/plain", kind: "preset" },
  ffx: { mime: "application/octet-stream", kind: "preset" },
  aep: { mime: "application/octet-stream", kind: "project" },
  prproj: { mime: "application/octet-stream", kind: "project" },
  drp: { mime: "application/octet-stream", kind: "project" },
  fig: { mime: "application/octet-stream", kind: "project" },
  sketch: { mime: "application/octet-stream", kind: "project", sniff: ZIP },
  json: { mime: "application/json", kind: "code" },
  js: { mime: "text/plain", kind: "code" },
  ts: { mime: "text/plain", kind: "code" },
  py: { mime: "text/plain", kind: "code" },
};

export const IMAGE_TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Sniffed types never accepted, whatever the extension says. */
export const BLOCKED_SNIFFED = new Set(["exe", "dll", "elf", "macho", "msi", "apk", "dmg", "deb", "rpm", "cab", "class", "dex", "wasm", "lnk"]);

export function extensionOf(name: string) {
  const m = /\.([A-Za-z0-9]{1,12})$/.exec(name);
  return m ? m[1].toLowerCase() : "";
}

export function kindOf(ext: string): FileKind | "other" {
  return ALLOWED_TYPES[ext]?.kind ?? "other";
}

export const ACCEPT_ATTR = Object.keys(ALLOWED_TYPES).map((e) => "." + e).join(",");
export const ACCEPT_IMAGES = Object.keys(IMAGE_TYPES).map((e) => "." + e).join(",");

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
}
