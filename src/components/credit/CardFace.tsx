import type { ReactNode } from "react";
import { Nfc } from "lucide-react";

const faces = [
  "bg-[linear-gradient(135deg,#1f1c2c_0%,#3a3355_45%,#928dab_100%)]",
  "bg-[linear-gradient(135deg,#0f2027_0%,#203a43_50%,#2c5364_100%)]",
  "bg-[linear-gradient(135deg,#3b0d2e_0%,#7a1f5c_50%,#e0617f_100%)]",
  "bg-[linear-gradient(135deg,#141e30_0%,#243b55_60%,#5b7db1_100%)]",
  "bg-[linear-gradient(135deg,#1a1a1a_0%,#3d3d3d_50%,#a8a8a8_100%)]",
  "bg-[linear-gradient(135deg,#2b1055_0%,#7597de_100%)]",
  "bg-[linear-gradient(135deg,#093028_0%,#237a57_100%)]",
  "bg-[linear-gradient(135deg,#42275a_0%,#734b6d_100%)]",
];

export const faceFor = (seed: string) => {
  let hash = 7;
  for (let index = 0; index < seed.length; index += 1) hash = (hash * 33 + seed.charCodeAt(index)) >>> 0;
  return faces[hash % faces.length];
};

/** A realistic-looking credit card front. */
export default function CardFace({ name, seed, footer, closed = false, action }: { name: string; seed?: string; footer?: ReactNode; closed?: boolean; action?: ReactNode }) {
  return (
    <div className={`relative aspect-[1.586] min-h-[11.5rem] w-full overflow-hidden rounded-[1.4rem] text-white shadow-[0_30px_60px_-25px_rgba(0,0,0,0.9)] ${faceFor(seed ?? name)} ${closed ? "grayscale" : ""}`}>
      <div className="absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
      <div className="absolute -bottom-20 -left-10 h-48 w-48 rounded-full bg-black/30 blur-2xl" />
      <div className="noise absolute inset-0 opacity-[0.12] mix-blend-overlay" />
      <div className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-sheen bg-gradient-to-r from-transparent via-white/[0.14] to-transparent" />
      <div className="absolute inset-0 rounded-[1.4rem] ring-1 ring-inset ring-white/15" />

      {/* Pinned with inset-0, not h-full: iOS Safari resolves percentage heights inside an aspect-ratio box wrongly and clipped the footer. */}
      <div className="absolute inset-0 flex flex-col justify-between p-5">
        <div className="flex items-start justify-between">
          <p className="max-w-[75%] truncate text-[15px] font-semibold tracking-tight drop-shadow">{name || "Card name"}</p>
          {action ?? <Nfc size={20} className="rotate-90 opacity-70" />}
        </div>
        <div className="h-8 w-11 rounded-md bg-gradient-to-br from-amber-200 via-yellow-400 to-amber-600 p-[3px] shadow-inner">
          <div className="grid h-full w-full grid-cols-3 gap-[2px] rounded-[3px] opacity-50">
            {Array.from({ length: 6 }).map((_, index) => (
              <span key={index} className="rounded-[1px] border border-amber-900/40" />
            ))}
          </div>
        </div>
        <div className="flex items-end justify-between gap-3">{footer}</div>
      </div>
    </div>
  );
}
