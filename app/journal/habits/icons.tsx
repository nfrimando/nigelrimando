// Inline SVG glyphs for the habits journal. Plain components: safe in server and client files.
import type { IconKind } from "@/lib/habits";

type GlyphProps = { size?: number; color?: string; className?: string };

/** Milk-tea cup with a straw. `fill` 0..1 is how full the cup looks. */
export function Cup({ size = 16, color = "currentColor", fill = 1, className }: GlyphProps & { fill?: number }) {
  const level = 7 + (1 - Math.max(0, Math.min(1, fill))) * 13; // y where the tea starts
  const id = `cup-${Math.round(fill * 100)}`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden>
      <defs>
        <clipPath id={id}>
          <path d="M6 7h12l-1.6 13.2a1.5 1.5 0 0 1-1.5 1.3H9.1a1.5 1.5 0 0 1-1.5-1.3z" />
        </clipPath>
      </defs>
      {fill > 0 && <rect x="0" y={level} width="24" height="24" fill={color} opacity={0.85} clipPath={`url(#${id})`} />}
      {fill > 0 && (
        <g fill="#FFFFFF" opacity={0.55} clipPath={`url(#${id})`}>
          <circle cx="10" cy="18.5" r="1" />
          <circle cx="13.5" cy="19" r="1" />
          <circle cx="12" cy="16.5" r="0.9" />
        </g>
      )}
      <path
        d="M6 7h12l-1.6 13.2a1.5 1.5 0 0 1-1.5 1.3H9.1a1.5 1.5 0 0 1-1.5-1.3z"
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M5 7h14" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M13 7l2-5h2.5" fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Moon whose lit part is `phase` 0 (new) … 1 (full). */
export function Moon({ size = 16, color = "currentColor", phase = 1, className }: GlyphProps & { phase?: number }) {
  const r = 10, cx = 12, cy = 12;
  const f = Math.max(0, Math.min(1, phase));
  const rx = r * Math.abs(1 - 2 * f);
  const sweep = f < 0.5 ? 0 : 1;
  const lit = `M${cx} ${cy - r} A${r} ${r} 0 0 1 ${cx} ${cy + r} A${rx} ${r} 0 0 ${sweep} ${cx} ${cy - r}Z`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx={cx} cy={cy} r={r} fill={color} opacity={0.1} />
      {f >= 1 ? <circle cx={cx} cy={cy} r={r} fill={color} /> : f > 0 && <path d={lit} fill={color} />}
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeOpacity={0.35} strokeWidth="1" />
    </svg>
  );
}

/** Capsule: empty outline, half filled, or full. */
export function Capsule({ size = 16, color = "currentColor", fill = 1, className }: GlyphProps & { fill?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden>
      <g transform="rotate(-45 12 12)">
        <path d="M12 6.5H7.5a5.5 5.5 0 0 0 0 11H12z" fill={fill > 0 ? color : "none"} opacity={fill > 0 ? 1 : 0} />
        <path d="M12 6.5h4.5a5.5 5.5 0 0 1 0 11H12z" fill={fill >= 1 ? color : "none"} opacity={fill >= 1 ? 0.55 : 0} />
        <rect x="2" y="6.5" width="20" height="11" rx="5.5" fill="none" stroke={color} strokeWidth="1.5" />
        <path d="M12 6.5v11" stroke={color} strokeWidth="1.2" opacity={0.6} />
      </g>
    </svg>
  );
}

export function Heart({ size = 16, color = "currentColor", fill = 1, className }: GlyphProps & { fill?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden>
      <path
        d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"
        fill={color}
        fillOpacity={0.08 + 0.92 * fill}
        stroke={color}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function People({ size = 16, color = "currentColor", fill = 1, className }: GlyphProps & { fill?: number }) {
  const o = 0.08 + 0.92 * fill;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden>
      <g stroke={color} strokeWidth="1.5" fill={color} fillOpacity={o}>
        <circle cx="9" cy="8" r="3.2" />
        <path d="M3 19.5a6 6 0 0 1 12 0z" strokeLinejoin="round" />
        <circle cx="16.5" cy="9" r="2.6" />
        <path d="M15.2 13.8a5 5 0 0 1 6.3 5.7h-4.2" strokeLinejoin="round" strokeLinecap="round" fillOpacity={0} />
      </g>
    </svg>
  );
}

export function Dot({ size = 16, color = "currentColor", fill = 1, className }: GlyphProps & { fill?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx="12" cy="12" r="8" fill={color} fillOpacity={0.08 + 0.92 * fill} stroke={color} strokeWidth="1.5" />
    </svg>
  );
}

/** One glyph per habit kind, drawn at a 0..1 intensity. */
export function HabitGlyph({ kind, ...p }: GlyphProps & { kind: IconKind; fill?: number }) {
  const fill = p.fill ?? 1;
  switch (kind) {
    case "cup": return <Cup {...p} fill={fill} />;
    case "moon": return <Moon {...p} phase={fill} />;
    case "capsule": return <Capsule {...p} fill={fill} />;
    case "heart": return <Heart {...p} fill={fill} />;
    case "people": return <People {...p} fill={fill} />;
    default: return <Dot {...p} fill={fill} />;
  }
}
