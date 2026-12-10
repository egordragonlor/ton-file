"use client";

import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { clsx } from "clsx";
import { Loader2 } from "lucide-react";
import { haptic } from "@/lib/client/telegram";

type Variant = "primary" | "secondary" | "ghost" | "danger";

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; size?: "md" | "lg" | "sm"; icon?: ReactNode }
>(function Button({ variant = "primary", loading, size = "md", icon, className, children, disabled, onClick, ...rest }, ref) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      onClick={(e) => {
        haptic.tap();
        onClick?.(e);
      }}
      className={clsx(
        "relative inline-flex items-center justify-center gap-2 rounded-2xl font-medium transition-all duration-200 active:scale-[0.97] disabled:opacity-40 disabled:active:scale-100 select-none",
        size === "lg" && "h-14 px-6 text-[15px]",
        size === "md" && "h-12 px-5 text-[15px]",
        size === "sm" && "h-9 px-3.5 text-sm rounded-xl",
        variant === "primary" &&
          "sheen text-[var(--on-accent)] bg-[linear-gradient(120deg,var(--a1)_0%,var(--a3)_50%,var(--a2)_100%)] bg-[length:200%_100%] [animation:btn-flow_6s_ease-in-out_infinite_alternate] shadow-[0_10px_34px_-10px_color-mix(in_srgb,var(--a1)_75%,transparent),inset_0_1px_0_rgba(255,255,255,0.22)] hover:brightness-110",
        variant === "secondary" && "border border-white/[0.08] bg-white/[0.045] text-white hover:bg-white/[0.07]",
        variant === "ghost" && "text-white/70 hover:text-white hover:bg-white/[0.04]",
        variant === "danger" && "bg-red-500/10 text-red-300 border border-red-500/20 hover:bg-red-500/15",
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  );
});

export function Card({ className, glow, ...rest }: HTMLAttributes<HTMLDivElement> & { glow?: boolean }) {
  return <div className={clsx("glass rounded-[22px]", glow && "gradient-border", className)} {...rest} />;
}

export function Badge({ tone = "neutral", children, className }: { tone?: "neutral" | "success" | "warn" | "danger" | "violet" | "blue"; children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider",
        tone === "neutral" && "bg-white/[0.06] text-white/60",
        tone === "success" && "bg-emerald-400/10 text-emerald-300",
        tone === "warn" && "bg-amber-400/10 text-amber-300",
        tone === "danger" && "bg-red-400/10 text-red-300",
        tone === "violet" && "bg-violet-500/15 text-violet-300",
        tone === "blue" && "bg-blue-500/15 text-blue-300",
        className,
      )}
    >
      {children}
    </span>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return (
    <input
      ref={ref}
      className={clsx(
        "h-12 w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 text-white placeholder:text-white/25 outline-none transition focus:border-violet-400/60 focus:bg-white/[0.05] focus:ring-4 focus:ring-violet-500/10",
        className,
      )}
      {...rest}
    />
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      className={clsx(
        "min-h-24 w-full resize-none rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-white placeholder:text-white/25 outline-none transition focus:border-violet-400/60 focus:bg-white/[0.05] focus:ring-4 focus:ring-violet-500/10",
        className,
      )}
      {...rest}
    />
  );
});

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block space-y-2">
      <span className="text-[13px] font-medium text-white/60">{label}</span>
      {children}
      {hint && <span className="block text-xs text-white/35">{hint}</span>}
    </label>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("skeleton rounded-2xl", className)} />;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between px-1">
      <h2 className="text-[12px] font-medium uppercase tracking-[0.16em] text-[#92929f]">{children}</h2>
      {action}
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <Card className="flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-white/[0.04] text-white/40">{icon}</div>
      <p className="font-display text-lg font-medium">{title}</p>
      {text && <p className="mt-1 max-w-64 text-sm text-white/45">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </Card>
  );
}

export function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => {
        haptic.select();
        onChange(!checked);
      }}
      className={clsx(
        "relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-40",
        checked ? "bg-violet-600" : "bg-white/10",
      )}
    >
      <span className={clsx("absolute top-1 size-5 rounded-full bg-white shadow transition-all duration-200", checked ? "left-6" : "left-1")} />
    </button>
  );
}
