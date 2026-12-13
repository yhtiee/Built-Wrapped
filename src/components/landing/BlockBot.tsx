// The hero's bot: an original isometric robot built from blocks, like the Built mark and the product skylines.
// Each block is drawn with three face tones (top, left, right), which is what gives it its 3D feel.

const COS = Math.cos(Math.PI / 6);
const K = 10; // pixels per iso unit

type Pt = [number, number];
const p = (x: number, y: number, z: number): Pt => [(x - y) * COS * K, ((x + y) * 0.5 - z) * K];
const pts = (list: Pt[]) => list.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ");

interface Box { x: number; y: number; z: number; w: number; d: number; h: number }

/** Visible faces of a box: top, left (the y = max plane) and right (the x = max plane). */
function faces({ x, y, z, w, d, h }: Box) {
  return {
    top: [p(x, y, z + h), p(x + w, y, z + h), p(x + w, y + d, z + h), p(x, y + d, z + h)],
    left: [p(x, y + d, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x, y + d, z + h)],
    right: [p(x + w, y, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x + w, y, z + h)],
  };
}
/** A rectangle on a box's left face: u runs along x, v up z. */
function onLeft(b: Box, u0: number, u1: number, v0: number, v1: number): Pt[] {
  const y = b.y + b.d;
  return [p(b.x + u0, y, b.z + v0), p(b.x + u1, y, b.z + v0), p(b.x + u1, y, b.z + v1), p(b.x + u0, y, b.z + v1)];
}
/** A rectangle on a box's right face: u runs along y, v up z. */
function onRight(b: Box, u0: number, u1: number, v0: number, v1: number): Pt[] {
  const x = b.x + b.w;
  return [p(x, b.y + u0, b.z + v0), p(x, b.y + u1, b.z + v0), p(x, b.y + u1, b.z + v1), p(x, b.y + u0, b.z + v1)];
}

const GREY = { top: "#ffffff", left: "#e6eaef", right: "#c9d1d9", edge: "#9aa4af" };
const GREEN = { top: "#4ac26b", left: "#2da44e", right: "#1a7f37", edge: "#116329" };

function Block({ box, tone = GREY }: { box: Box; tone?: typeof GREY }) {
  const f = faces(box);
  return (
    <g stroke={tone.edge} strokeWidth={0.8} strokeLinejoin="round">
      <polygon points={pts(f.left)} fill={tone.left} />
      <polygon points={pts(f.right)} fill={tone.right} />
      <polygon points={pts(f.top)} fill={tone.top} />
    </g>
  );
}

const leftArm: Box = { x: -2.4, y: 3.5, z: 1.5, w: 2.4, d: 3, h: 5 };
const body: Box = { x: 2, y: 2, z: 0, w: 8, d: 6, h: 7.5 };
const rightArm: Box = { x: 10, y: 3.5, z: 1.5, w: 2.4, d: 3, h: 5 };
const neck: Box = { x: 5, y: 4, z: 7.5, w: 2, d: 2, h: 1.5 };
const head: Box = { x: 0, y: 0, z: 9, w: 12, d: 10, h: 9 };
const stem: Box = { x: 5.6, y: 4.6, z: 18, w: 0.8, d: 0.8, h: 2.5 };
const antenna: Box = { x: 4.5, y: 3.5, z: 20.5, w: 3, d: 3, h: 3 };

// Bounds of the drawing, for the viewBox (with room for the float and the shadow).
const all = [leftArm, body, rightArm, head, antenna].flatMap((b) => Object.values(faces(b)).flat());
const minX = Math.min(...all.map((q) => q[0])) - 14;
const maxX = Math.max(...all.map((q) => q[0])) + 14;
const minY = Math.min(...all.map((q) => q[1])) - 10;
const maxY = Math.max(...all.map((q) => q[1])) + 26;

const shadow = p(6, 5, 0);
const scanTravel = 8.6; // iso units along the visor
const scanVec = { dx: scanTravel * COS * K, dy: scanTravel * 0.5 * K };

export function BlockBot({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox={`${minX.toFixed(1)} ${minY.toFixed(1)} ${(maxX - minX).toFixed(1)} ${(maxY - minY).toFixed(1)}`}
      className={className}
      aria-hidden
    >
      <defs>
        <filter id="bot-shadow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>
      <ellipse cx={shadow[0]} cy={shadow[1] + 18} rx={78} ry={20} fill="#0d1117" opacity={0.14} filter="url(#bot-shadow)" />

      <g className="animate-float motion-reduce:animate-none">
        <Block box={leftArm} />
        <Block box={body} />
        {/* Intake slot on the front, and the "+" that lights when products come out. */}
        <polygon points={pts(onLeft(body, 1.4, 6.6, 4.6, 6))} fill="#0d1117" />
        <g className="animate-hero-plus motion-reduce:animate-none">
          <polygon points={pts(onLeft(body, 3.6, 4.4, 0.9, 3.5))} fill="#2da44e" />
          <polygon points={pts(onLeft(body, 2.7, 5.3, 1.8, 2.6))} fill="#2da44e" />
        </g>
        <Block box={rightArm} />
        <Block box={neck} />
        <Block box={head} />
        {/* Visor with two eyes, and the scan bar that sweeps while it reads. */}
        <polygon points={pts(onLeft(head, 1.2, 10.8, 2, 6.8))} fill="#0d1117" stroke="#0d1117" strokeWidth={0.8} strokeLinejoin="round" />
        <polygon points={pts(onLeft(head, 3, 4.6, 3.7, 5.3))} fill="#e6edf3" className="animate-hero-blink motion-reduce:animate-none" />
        <polygon points={pts(onLeft(head, 7.4, 9, 3.7, 5.3))} fill="#e6edf3" className="animate-hero-blink motion-reduce:animate-none" />
        <polygon
          points={pts(onLeft(head, 1.2, 2, 2, 6.8))}
          fill="#3fb950"
          opacity={0}
          className="animate-hero-scan motion-reduce:animate-none"
          style={{ ["--dx" as string]: `${scanVec.dx}px`, ["--dy" as string]: `${scanVec.dy}px` }}
        />
        {/* Side vent on the head. */}
        {[2.5, 4, 5.5].map((v) => (
          <polygon key={v} points={pts(onRight(head, 3, 7, v, v + 0.6))} fill="#9aa4af" />
        ))}
        <Block box={stem} />
        <g className="animate-hero-antenna motion-reduce:animate-none">
          <Block box={antenna} tone={GREEN} />
        </g>
      </g>
    </svg>
  );
}
