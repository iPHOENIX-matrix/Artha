const palettes = [
  "from-violet-500 to-indigo-600",
  "from-sky-400 to-blue-600",
  "from-emerald-400 to-teal-600",
  "from-rose-400 to-pink-600",
  "from-amber-400 to-orange-600",
  "from-fuchsia-500 to-purple-600",
  "from-cyan-400 to-sky-600",
];

export const paletteFor = (seed: string) => {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  return palettes[hash % palettes.length];
};

/** Rounded gradient tile with the first letters of a name. */
export default function Monogram({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  const dims = { sm: "h-9 w-9 text-xs rounded-xl", md: "h-11 w-11 text-sm rounded-2xl", lg: "h-14 w-14 text-base rounded-[1.25rem]" }[size];
  return (
    <span className={`relative grid shrink-0 place-items-center bg-gradient-to-br font-semibold text-white shadow-lg ${dims} ${paletteFor(name)}`}>
      <span className="absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/25" />
      {initials || "•"}
    </span>
  );
}
