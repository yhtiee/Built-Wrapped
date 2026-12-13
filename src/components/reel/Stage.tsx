/** The 9:16 dark stage. Slides size everything in container units (cqw) so they scale to any stage size. */
export function Stage({ children, className = "", label }: { children: React.ReactNode; className?: string; label?: string }) {
  return (
    <div
      role="region"
      aria-label={label}
      className={"@container relative aspect-[9/16] overflow-hidden bg-reel text-reel-ink " + className}
    >
      {children}
    </div>
  );
}
