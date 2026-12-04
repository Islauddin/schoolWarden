/** "The Guarded Book": a shield holding an open book whose fold is the W, with the child (dot) above. */
export function LogoMark({ size = 40, onDark = false }: { size?: number; onDark?: boolean }) {
  const line = onDark ? "#FFFFFF" : "#2B3A8C";
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path
        d="M32 4 L55 12 V31 C55 46 45 55 32 60 C19 55 9 46 9 31 V12 Z"
        fill={onDark ? "#FFFFFF" : "none"}
        fillOpacity={onDark ? 0.08 : undefined}
        stroke={line}
        strokeWidth="3.4"
        strokeLinejoin="round"
      />
      <path
        d="M15 25 C21 22 27 23 32 27 C37 23 43 22 49 25"
        fill="none"
        stroke={onDark ? "#F2A900" : "#D99A00"}
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <path
        d="M15 25 L22.5 45 L32 31 L41.5 45 L49 25"
        fill="none"
        stroke={line}
        strokeWidth="3.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="16.5" r="4" fill="#F2A900" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`tracking-tight ${className}`}>
      <span className="font-medium">School</span>
      <span className="font-extrabold">Warden</span>
    </span>
  );
}
