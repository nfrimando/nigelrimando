"use client";

import { useEffect, useRef, useState } from "react";

/**
 * One tooltip for a whole region: any descendant with `data-tip` shows it on hover (mouse) or tap (touch).
 * Event delegation keeps thousands of calendar cells as plain server-rendered divs.
 */
export default function TipLayer({ children, className }: { children: React.ReactNode; className?: string }) {
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  function show(target: EventTarget | null) {
    const el = (target as HTMLElement | null)?.closest?.("[data-tip]") as HTMLElement | null;
    if (!el || !ref.current?.contains(el)) return setTip(null);
    const r = el.getBoundingClientRect();
    setTip({ text: el.dataset.tip ?? "", x: r.left + r.width / 2, y: r.top });
  }

  useEffect(() => {
    if (!tip) return;
    const hide = () => setTip(null);
    window.addEventListener("scroll", hide, { passive: true, capture: true });
    return () => window.removeEventListener("scroll", hide, { capture: true });
  }, [tip]);

  return (
    <div
      ref={ref}
      className={className}
      onPointerOver={(e) => e.pointerType === "mouse" && show(e.target)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setTip(null)}
      onClick={(e) => show(e.target)}
    >
      {children}
      {tip && (
        <div
          role="tooltip"
          className="habit-rise pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full rounded-lg bg-[var(--text)] px-2.5 py-1.5 text-[11px] font-medium text-white shadow-lg whitespace-nowrap"
          style={{ left: Math.min(Math.max(tip.x, 80), window.innerWidth - 80), top: tip.y - 6, animationDuration: "180ms" }}
        >
          {tip.text}
        </div>
      )}
    </div>
  );
}
