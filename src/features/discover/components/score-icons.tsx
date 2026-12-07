/**
 * Inline SVG icons for review aggregators. Hand-drawn shapes that evoke
 * each service's visual identity without literally copying their assets:
 *   - TomatoIcon: red splat for "fresh" (≥60%), green for "rotten".
 *   - PopcornIcon: red-and-white striped popcorn bucket for RT audience score.
 *   - ImdbWordmark: yellow rounded tile with "IMDb" wordmark.
 *   - FilmaffinityTile: royal-blue badge with golden star + "FA" monogram.
 *   - MetacriticTile: rounded color tile with a bold "M". Color follows
 *     Metacritic's official semaphore (green ≥61 / yellow 40–60 / red <40).
 */

import { cn } from "@/lib/utils";

type IconProps = { className?: string };

export function TomatoIcon({ fresh, className }: IconProps & { fresh: boolean }) {
  if (!fresh) {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn("shrink-0", className)}>
        <title>Rotten Tomatoes (rotten)</title>
        <path
          d="M5 14 Q3.5 10 7 8 Q9.5 4 14 6 Q18.5 4.5 20 10 Q22 13.5 19 16 Q18 21 12 19 Q5.5 20.5 5 14 Z"
          fill="#65a30d"
        />
        <circle cx="9.5" cy="11.5" r="1.4" fill="#3f6212" opacity="0.55" />
        <circle cx="15" cy="14" r="1" fill="#3f6212" opacity="0.55" />
        <circle cx="13" cy="9" r="0.8" fill="#3f6212" opacity="0.55" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn("shrink-0", className)}>
      <title>Rotten Tomatoes (fresh)</title>
      <path
        d="M9 4.5 C9 6.2 10.2 7 12 7 C13.8 7 15 6.2 15 4.5 C15 6 13.8 6.6 12 6.6 C10.2 6.6 9 6 9 4.5 Z"
        fill="#16a34a"
      />
      <path d="M11.4 3 L12.6 3 L12.4 7 L11.6 7 Z" fill="#16a34a" />
      <circle cx="12" cy="14" r="8" fill="#dc2626" />
      <ellipse cx="9" cy="11.5" rx="1.6" ry="2.2" fill="#fca5a5" opacity="0.55" />
    </svg>
  );
}

export function PopcornIcon({ positive = true, className }: IconProps & { positive?: boolean }) {
  const stripe = positive ? "#dc2626" : "#65a30d";
  const kernels = positive ? "#fde047" : "#a3e635";
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn("shrink-0", className)}>
      <title>Rotten Tomatoes Audience</title>
      {/* Golden popcorn pile */}
      <circle cx="9" cy="7.5" r="2.6" fill={kernels} />
      <circle cx="12" cy="6.2" r="2.8" fill="#facc15" />
      <circle cx="15" cy="7.6" r="2.5" fill={kernels} />
      {/* Striped bucket */}
      <path
        d="M6.5 9.5 H17.5 L16 20.5 H8 L6.5 9.5 Z"
        fill="#f8fafc"
        stroke="#cbd5e1"
        strokeWidth="0.7"
      />
      <path d="M8.7 9.8 L9.5 20.2 H11.2 L10.8 9.8 Z" fill={stripe} />
      <path d="M13.2 9.8 L12.8 20.2 H14.5 L15.3 9.8 Z" fill={stripe} />
      <rect x="5.8" y="9" width="12.4" height="1.8" rx="0.8" fill={stripe} />
    </svg>
  );
}

export function ImdbWordmark({ className }: IconProps) {
  return (
    <svg viewBox="0 0 36 16" fill="none" aria-hidden className={cn("shrink-0", className)}>
      <title>IMDb</title>
      <rect width="36" height="16" rx="2.5" fill="#f5c518" />
      <text
        x="18"
        y="11.5"
        fontFamily="system-ui, sans-serif"
        fontSize="9"
        fontWeight="900"
        textAnchor="middle"
        fill="#000"
        letterSpacing="-0.3"
      >
        IMDb
      </text>
    </svg>
  );
}

export function FilmaffinityTile({ className }: IconProps) {
  return (
    <svg viewBox="0 0 34 16" fill="none" aria-hidden className={cn("shrink-0", className)}>
      <title>FilmAffinity</title>
      <rect width="34" height="16" rx="2.5" fill="#004A8F" />
      <path
        d="M8.5 3.1 L9.7 6.1 L12.9 6.3 L10.4 8.3 L11.2 11.4 L8.5 9.6 L5.8 11.4 L6.6 8.3 L4.1 6.3 L7.3 6.1 Z"
        fill="#FFD200"
      />
      <text
        x="23.5"
        y="11.4"
        fontFamily="system-ui, sans-serif"
        fontSize="8.8"
        fontWeight="900"
        textAnchor="middle"
        fill="#FFFFFF"
        letterSpacing="-0.2"
      >
        FA
      </text>
    </svg>
  );
}

export function MetacriticTile({ value, className }: IconProps & { value: number }) {
  const fill = value >= 61 ? "#36b37e" : value >= 40 ? "#ffbd3f" : "#ff6874";
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden className={cn("shrink-0", className)}>
      <title>Metacritic</title>
      <rect width="16" height="16" rx="3" fill={fill} />
      <text
        x="8"
        y="12"
        fontFamily="system-ui, sans-serif"
        fontSize="10"
        fontWeight="900"
        textAnchor="middle"
        fill="#fff"
      >
        M
      </text>
    </svg>
  );
}
