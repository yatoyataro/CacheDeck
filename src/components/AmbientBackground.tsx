import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

export function AmbientBackground() {
  const spotRef = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const isStudyRoute = pathname.startsWith("/study");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    if (reduced || coarse) return;

    let raf = 0;
    let nextX = window.innerWidth * 0.5;
    let nextY = window.innerHeight * 0.25;

    const onMove = (e: PointerEvent) => {
      nextX = e.clientX;
      nextY = e.clientY;
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        if (spotRef.current) {
          spotRef.current.style.setProperty("--spot-x", `${nextX}px`);
          spotRef.current.style.setProperty("--spot-y", `${nextY}px`);
        }
      });
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-0 pointer-events-none overflow-hidden transition-opacity duration-300 ${
        isStudyRoute ? "opacity-45" : "opacity-100"
      }`}
    >
      {/* Architectural dot grid */}
      <div className="absolute inset-0 bg-dot-grid" />

      {/* Calm static ambient corner glows */}
      <div
        className="absolute -top-40 -left-32 w-[520px] h-[520px] rounded-full blur-3xl opacity-45 dark:opacity-30"
        style={{
          background: "radial-gradient(circle, hsl(var(--primary) / 0.16) 0%, transparent 70%)",
        }}
      />
      <div
        className="absolute -bottom-44 -right-32 w-[560px] h-[560px] rounded-full blur-3xl opacity-40 dark:opacity-25"
        style={{
          background: "radial-gradient(circle, hsl(var(--accent) / 0.14) 0%, transparent 70%)",
        }}
      />

      {/* Pointer-tracking soft spotlight (GPU translate3d only) */}
      <div
        ref={spotRef}
        className="hidden md:block absolute top-0 left-0 w-[560px] h-[560px] rounded-full will-change-transform opacity-70 dark:opacity-55"
        style={{
          background: "radial-gradient(circle, hsl(var(--primary) / 0.085) 0%, transparent 68%)",
          transform: "translate3d(var(--spot-x, 50vw), var(--spot-y, 24vh), 0) translate(-50%, -50%)",
        }}
      />
    </div>
  );
}
