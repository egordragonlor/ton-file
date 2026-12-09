/**
 * Allow-list of sellable file types. The server sets Content-Type from this
 * table (never from the browser), and after upload sniffs magic bytes to
 * reject disguised executables.
 */
export const ALLOWED_TYPES: Record<string, { mime: string; kind: FileKind }> = {
  pdf: { mime: "application/pdf", kind: "document" },
  epub: { mime: "application/epub+zip", kind: "document" },
  txt: { mime: "text/plain", kind: "document" },
  md: { mime: "text/markdown", kind: "document" },
  csv: { mime: "text/csv", kind: "document" },
  json: { mime: "application/json", kind: "document" },
  doc: { mime: "application/msword", kind: "document" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", kind: "document" },
  xls: { mime: "application/vnd.ms-excel", kind: "document" },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", kind: "document" },
  ppt: { mime: "application/vnd.ms-powerpoint", kind: "document" },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", kind: "document" },
  png: { mime: "image/png", kind: "image" },
  jpg: { mime: "image/jpeg", kind: "image" },
  jpeg: { mime: "image/jpeg", kind: "image" },
  webp: { mime: "image/webp", kind: "image" },
  gif: { mime: "image/gif", kind: "image" },
  psd: { mime: "image/vnd.adobe.photoshop", kind: "image" },
  ai: { mime: "application/postscript", kind: "image" },
  mp3: { mime: "audio/mpeg", kind: "audio" },
  wav: { mime: "audio/wav", kind: "audio" },
  flac: { mime: "audio/flac", kind: "audio" },
  m4a: { mime: "audio/mp4", kind: "audio" },
  mp4: { mime: "video/mp4", kind: "video" },
  mov: { mime: "video/quicktime", kind: "video" },
  webm: { mime: "video/webm", kind: "video" },
  zip: { mime: "application/zip", kind: "archive" },
  rar: { mime: "application/vnd.rar", kind: "archive" },
  "7z": { mime: "application/x-7z-compressed", kind: "archive" },
  glb: { mime: "model/gltf-binary", kind: "3d" },
  gltf: { mime: "model/gltf+json", kind: "3d" },
  obj: { mime: "model/obj", kind: "3d" },
  fbx: { mime: "application/octet-stream", kind: "3d" },
  stl: { mime: "model/stl", kind: "3d" },
  blend: { mime: "application/octet-stream", kind: "3d" },
  ttf: { mime: "font/ttf", kind: "font" },
  otf: { mime: "font/otf", kind: "font" },
  woff2: { mime: "font/woff2", kind: "font" },
  cube: { mime: "text/plain", kind: "preset" },
  xmp: { mime: "application/rdf+xml", kind: "preset" },
  lrtemplate: { mime: "text/plain", kind: "preset" },
  aep: { mime: "application/octet-stream", kind: "project" },
  prproj: { mime: "application/octet-stream", kind: "project" },
  fig: { mime: "application/octet-stream", kind: "project" },
  sketch: { mime: "application/octet-stream", kind: "project" },
};

export type FileKind = "document" | "image" | "audio" | "video" | "archive" | "3d" | "font" | "preset" | "project";

/** Detected types that are never accepted, whatever the extension says. */
export const BLOCKED_SNIFFED_MIME = new Set([
  "application/x-msdownload",
  "application/x-dosexec",
  "application/x-elf",
  "application/x-mach-binary",
  "application/x-executable",
  "application/vnd.microsoft.portable-executable",
  "application/x-sharedlib",
  "application/vnd.android.package-archive",
  "application/x-apple-diskimage",
  "application/x-msi",
]);

export function extensionOf(name: string) {
  const m = /\.([A-Za-z0-9]{1,12})$/.exec(name);
  return m ? m[1].toLowerCase() : "";
}

export function kindOf(ext: string): FileKind | "other" {
  return ALLOWED_TYPES[ext]?.kind ?? "other";
}

export const ACCEPT_ATTR = Object.keys(ALLOWED_TYPES).map((e) => "." + e).join(",");
