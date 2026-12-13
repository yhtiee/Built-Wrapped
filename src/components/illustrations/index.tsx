// Nine small line illustrations for the landing page. Shared rules: 160×120 viewBox, 1.5px grey strokes,
// exactly one green element that carries the idea, no fills except that accent. Decorative (aria-hidden).

function Frame({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 160 120"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={"text-[#8c959f] " + className}
    >
      {children}
    </svg>
  );
}

const G = "var(--color-accent)";

/** 01 Connect: your profile linked to your repositories. */
export function ConnectArt(p: { className?: string }) {
  return (
    <Frame {...p}>
      <rect x="14" y="34" width="44" height="52" rx="4" />
      <circle cx="36" cy="52" r="8" />
      <path d="M24 74c3-6 7-8 12-8s9 2 12 8" />
      <path d="M58 60h40" strokeDasharray="3 4" />
      <circle cx="78" cy="60" r="7" fill={G} stroke={G} />
      <path d="m75 60 2.2 2.2L81.5 58" stroke="#fff" />
      <rect x="104" y="30" width="44" height="14" rx="2" />
      <rect x="104" y="53" width="44" height="14" rx="2" />
      <rect x="104" y="76" width="44" height="14" rx="2" />
      <path d="M110 37h14M110 60h20M110 83h10" />
    </Frame>
  );
}

/** 02 Read: a diff, with the line that adds something picked out. */
export function ReadArt(p: { className?: string }) {
  return (
    <Frame {...p}>
      <rect x="22" y="16" width="96" height="88" rx="4" />
      <path d="M22 30h96" />
      <path d="M32 42h6M44 42h40" />
      <path d="M32 54h6M44 54h56" />
      <path d="M32 78h6M44 78h30" />
      <path d="M32 90h6M44 90h48" />
      <rect x="28" y="61" width="84" height="11" rx="1.5" fill={G} stroke={G} fillOpacity="0.14" />
      <path d="M32 66.5h6M35 63.5v6M44 66.5h52" stroke={G} />
      <circle cx="122" cy="74" r="16" />
      <path d="m133.5 85.5 12 12" />
    </Frame>
  );
}

/** 03 Reel: a 9:16 frame with story bars and a block build. */
export function ReelArt(p: { className?: string }) {
  return (
    <Frame {...p}>
      <rect x="52" y="6" width="56" height="108" rx="6" />
      <path d="M60 15h10M73 15h10M86 15h14" />
      <rect x="62" y="70" width="8" height="8" />
      <rect x="72" y="70" width="8" height="8" />
      <rect x="72" y="60" width="8" height="8" />
      <rect x="82" y="70" width="8" height="8" />
      <rect x="82" y="60" width="8" height="8" />
      <rect x="82" y="50" width="8" height="8" fill={G} stroke={G} />
      <rect x="92" y="70" width="6" height="8" />
      <path d="M62 88h36M62 96h24" />
    </Frame>
  );
}

/** Public repos only: the public repo is read; the private one is left alone. */
export function PublicOnlyArt(p: { className?: string }) {
  return (
    <Frame {...p}>
      <path d="M26 24h34a6 6 0 0 1 6 6v62H32a6 6 0 0 1-6-6z" />
      <path d="M26 86a6 6 0 0 1 6-6h34" />
      <path d="M36 38h20M36 48h14" />
      <circle cx="58" cy="94" r="9" fill={G} stroke={G} />
      <path d="m54 94 3 3 5.5-6" stroke="#fff" />
      <g strokeDasharray="3 4">
        <path d="M94 24h34a6 6 0 0 1 6 6v62h-34a6 6 0 0 1-6-6z" />
      </g>
      <rect x="104" y="54" width="20" height="16" rx="2" />
      <path d="M108 54v-5a6 6 0 0 1 12 0v5" />
    </Frame>
  );
}

/** Read-only: we look, we don't write. */
export function ReadOnlyArt(p: { className?: string }) {
  return (
    <Frame {...p}>
      <path d="M14 58c14-20 30-30 46-30s32 10 46 30c-14 20-30 30-46 30S28 78 14 58z" />
      <circle cx="60" cy="58" r="13" />
      <circle cx="60" cy="58" r="5" fill={G} stroke={G} />
      <path d="m118 86 22-22 8 8-22 22-10 2z" />
      <path d="m134 68 8 8" />
      <path d="M112 62 150 100" />
    </Frame>
  );
}

/** AI wrote it, so you check it: a summary with a box still to tick. */
export function CheckArt(p: { className?: string }) {
  return (
    <Frame {...p}>
      <rect x="30" y="12" width="78" height="96" rx="4" />
      <path d="M42 28h40M42 38h54M42 48h30" />
      <rect x="42" y="64" width="10" height="10" rx="1.5" fill={G} stroke={G} />
      <path d="m44.5 69 2.2 2.2L50 67" stroke="#fff" />
      <path d="M58 69h34" />
      <rect x="42" y="82" width="10" height="10" rx="1.5" />
      <path d="M58 87h26" />
      <path d="M114 30c8 2 14 8 16 16-2 8-8 14-16 16" strokeDasharray="2 4" />
    </Frame>
  );
}

/** Private until you publish: a reel behind a switch. */
export function PrivateArt(p: { className?: string }) {
  return (
    <Frame {...p}>
      <rect x="22" y="14" width="50" height="92" rx="5" />
      <path d="M30 22h34" />
      <rect x="37" y="54" width="20" height="16" rx="2" />
      <path d="M41 54v-5a6 6 0 0 1 12 0v5" />
      <rect x="92" y="48" width="48" height="24" rx="12" />
      <circle cx="104" cy="60" r="8" fill={G} stroke={G} />
      <path d="M92 86h48" strokeDasharray="3 4" />
    </Frame>
  );
}

/** Delete any time: the blocks lift away, one outline left behind. */
export function DeleteArt(p: { className?: string }) {
  return (
    <Frame {...p}>
      <path d="M30 96h100" />
      <rect x="40" y="76" width="18" height="18" />
      <rect x="60" y="76" width="18" height="18" strokeDasharray="3 3" />
      <rect x="80" y="76" width="18" height="18" strokeDasharray="3 3" />
      <rect x="60" y="56" width="18" height="18" strokeDasharray="3 3" />
      <rect x="100" y="30" width="18" height="18" transform="rotate(14 109 39)" />
      <path d="M92 56 104 50" strokeDasharray="2 3" />
      <path d="M124 20 134 30M134 20 124 30" stroke={G} strokeWidth="2" />
    </Frame>
  );
}

/** Closing call: the next block going onto the build. */
export function NextBlockArt(p: { className?: string }) {
  return (
    <Frame {...p}>
      <path d="M16 104h128" />
      {[24, 44, 64, 84, 104, 124].map((x) => (
        <rect key={x} x={x} y="86" width="16" height="16" />
      ))}
      {[44, 64, 104].map((x) => (
        <rect key={x} x={x} y="68" width="16" height="16" />
      ))}
      <rect x="64" y="50" width="16" height="16" />
      <rect x="84" y="28" width="16" height="16" fill={G} stroke={G} />
      <path d="M92 48v14M88 58l4 4 4-4" strokeDasharray="0" />
    </Frame>
  );
}
