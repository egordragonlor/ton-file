import { Box, Sparkles, Clapperboard, Palette, Code2, Music, Type, LayoutTemplate, SlidersHorizontal, BookOpen, File, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  box: Box,
  sparkles: Sparkles,
  clapperboard: Clapperboard,
  palette: Palette,
  code: Code2,
  music: Music,
  type: Type,
  layout: LayoutTemplate,
  sliders: SlidersHorizontal,
  book: BookOpen,
  file: File,
};

export function CategoryIcon({ icon, className }: { icon: string; className?: string }) {
  const I = ICONS[icon] ?? File;
  return <I className={className} strokeWidth={1.7} aria-hidden />;
}
