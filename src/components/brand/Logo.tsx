// The Built mark: a block with one notch taken out of its top-right corner, the last piece being placed.
export function Mark({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden className={className}>
      <path d="M1 5h10V1h6v16H1z" fill="currentColor" />
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={"inline-flex items-center gap-2 font-semibold tracking-tight " + className}>
      <Mark className="text-accent" />
      <span>Built Wrapped</span>
    </span>
  );
}
