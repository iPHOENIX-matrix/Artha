/** Fixed ambient background: drifting aurora light, grain, and vignette. */
export default function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-ink-950">
      <div className="absolute -left-[20%] -top-[15%] h-[70vh] w-[70vh] animate-aurora rounded-full bg-[radial-gradient(circle,rgba(124,92,255,0.32),transparent_65%)] blur-3xl" />
      <div className="absolute -right-[25%] top-[20%] h-[65vh] w-[65vh] animate-aurora-slow rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.18),transparent_65%)] blur-3xl" />
      <div className="absolute -bottom-[25%] left-[10%] h-[60vh] w-[60vh] animate-aurora rounded-full bg-[radial-gradient(circle,rgba(16,185,129,0.12),transparent_65%)] blur-3xl [animation-delay:-11s]" />
      <div className="noise absolute inset-0 opacity-[0.035] mix-blend-overlay" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,rgba(0,0,0,0.65)_100%)]" />
    </div>
  );
}
