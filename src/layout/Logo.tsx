export function Logo({ className }: { className?: string }) {
  return (
    <span className={className} aria-label="ballR">
      <span className="text-xl tracking-[-0.02em] text-ink">ball</span>
      <span className="text-xl tracking-[-0.02em] text-accent">R</span>
    </span>
  );
}
