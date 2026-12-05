import { useId } from "react";

interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = "w-9 h-9" }: BrandLogoProps) {
  const uid = useId().replace(/:/g, "");
  const baseGradId = `${uid}-base`;
  const ambientGlowId = `${uid}-glow`;
  const backGradId = `${uid}-back`;
  const frontGradId = `${uid}-front`;
  const shadowId = `${uid}-shadow`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={baseGradId} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#172236" />
          <stop offset="55%" stopColor="#0E1525" />
          <stop offset="100%" stopColor="#080C16" />
        </linearGradient>
        <radialGradient
          id={ambientGlowId}
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(18 14) rotate(45) scale(46)"
        >
          <stop offset="0%" stopColor="#14B8A6" stopOpacity="0.22" />
          <stop offset="60%" stopColor="#0EA5E9" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#080C16" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={backGradId} x1="16" y1="12" x2="46" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2DD4BF" />
          <stop offset="100%" stopColor="#0891B2" />
        </linearGradient>
        <linearGradient id={frontGradId} x1="18" y1="14" x2="48" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FCD34D" />
          <stop offset="48%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#EA580C" />
        </linearGradient>
        <filter
          id={shadowId}
          x="11"
          y="11"
          width="44"
          height="50"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feDropShadow dx="-1.5" dy="3" stdDeviation="2.5" floodColor="#030712" floodOpacity="0.45" />
        </filter>
      </defs>

      <path
        d="M32 2 C49.5 2 55.2 2 58.6 5.4 C62 8.8 62 14.5 62 32 C62 49.5 62 55.2 58.6 58.6 C55.2 62 49.5 62 32 62 C14.5 62 8.8 62 5.4 58.6 C2 55.2 2 49.5 2 32 C2 14.5 2 8.8 5.4 5.4 C8.8 2 14.5 2 32 2 Z"
        fill={`url(#${baseGradId})`}
      />
      <path
        d="M32 2 C49.5 2 55.2 2 58.6 5.4 C62 8.8 62 14.5 62 32 C62 49.5 62 55.2 58.6 58.6 C55.2 62 49.5 62 32 62 C14.5 62 8.8 62 5.4 58.6 C2 55.2 2 49.5 2 32 C2 14.5 2 8.8 5.4 5.4 C8.8 2 14.5 2 32 2 Z"
        fill={`url(#${ambientGlowId})`}
      />
      <path
        d="M32 2.6 C49.2 2.6 54.8 2.6 58.1 5.9 C61.4 9.2 61.4 14.8 61.4 32 C61.4 49.2 61.4 54.8 58.1 58.1 C54.8 61.4 49.2 61.4 32 61.4 C14.8 61.4 9.2 61.4 5.9 58.1 C2.6 54.8 2.6 49.2 2.6 32 C2.6 14.8 2.6 9.2 5.9 5.9 C9.2 2.6 14.8 2.6 32 2.6 Z"
        stroke="#FFFFFF"
        strokeOpacity="0.14"
        strokeWidth="1.2"
      />

      <g transform="rotate(-10 31 32)">
        <rect x="16" y="14" width="29" height="35" rx="6.5" fill={`url(#${backGradId})`} fillOpacity="0.88" />
        <rect x="16.45" y="14.45" width="28.1" height="34.1" rx="6.05" stroke="#FFFFFF" strokeOpacity="0.3" strokeWidth="0.9" />
      </g>

      <g transform="rotate(5 34 33)" filter={`url(#${shadowId})`}>
        <rect x="19" y="15" width="29" height="35" rx="6.5" fill={`url(#${frontGradId})`} />
        <rect x="19.45" y="15.45" width="28.1" height="34.1" rx="6.05" stroke="#FFFFFF" strokeOpacity="0.38" strokeWidth="0.9" />
        <path
          d="M35.2 23.2 L27.3 33.8 C27.0 34.2 27.3 34.8 27.8 34.8 H32.6 L30.7 42.3 C30.5 42.9 31.3 43.3 31.7 42.8 L39.7 32.1 C40.0 31.7 39.7 31.1 39.2 31.1 H34.4 L36.2 23.7 C36.4 23.1 35.6 22.7 35.2 23.2 Z"
          fill="#FFFFFF"
        />
      </g>
    </svg>
  );
}
