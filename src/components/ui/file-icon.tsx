import { clsx } from "clsx";
import { FileText, Image as ImageIcon, Music, Video, Archive, Box, Type, SlidersHorizontal, Layers, File, Code2 } from "lucide-react";
import { kindOf } from "@/lib/shared/file-types";

const MAP = {
  document: { Icon: FileText, g: "from-violet-500/30 to-indigo-500/10", c: "text-violet-300" },
  image: { Icon: ImageIcon, g: "from-fuchsia-500/30 to-violet-500/10", c: "text-fuchsia-300" },
  audio: { Icon: Music, g: "from-cyan-500/30 to-blue-500/10", c: "text-cyan-300" },
  video: { Icon: Video, g: "from-blue-500/30 to-indigo-500/10", c: "text-blue-300" },
  archive: { Icon: Archive, g: "from-amber-500/25 to-orange-500/5", c: "text-amber-300" },
  "3d": { Icon: Box, g: "from-emerald-500/25 to-cyan-500/5", c: "text-emerald-300" },
  font: { Icon: Type, g: "from-pink-500/25 to-rose-500/5", c: "text-pink-300" },
  preset: { Icon: SlidersHorizontal, g: "from-sky-500/25 to-blue-500/5", c: "text-sky-300" },
  project: { Icon: Layers, g: "from-indigo-500/30 to-violet-500/10", c: "text-indigo-300" },
  code: { Icon: Code2, g: "from-lime-500/25 to-emerald-500/5", c: "text-lime-300" },
  other: { Icon: File, g: "from-white/10 to-white/0", c: "text-white/60" },
} as const;

export function FileIcon({ ext, size = "md" }: { ext: string; size?: "sm" | "md" | "lg" | "xl" }) {
  const { Icon, g, c } = MAP[kindOf(ext)];
  return (
    <div
      className={clsx(
        "relative grid shrink-0 place-items-center rounded-2xl border border-white/[0.08] bg-gradient-to-br",
        g,
        size === "sm" && "size-10 rounded-xl",
        size === "md" && "size-12",
        size === "lg" && "size-16",
        size === "xl" && "size-24 rounded-[28px]",
      )}
    >
      <Icon className={clsx(c, size === "sm" ? "size-4" : size === "xl" ? "size-10" : size === "lg" ? "size-7" : "size-5")} strokeWidth={1.6} />
      {(size === "lg" || size === "xl") && (
        <span className="absolute -bottom-2 rounded-md border border-white/10 bg-black px-1.5 py-0.5 font-mono text-[10px] uppercase text-white/70">
          {ext}
        </span>
      )}
    </div>
  );
}
