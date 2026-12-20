import { Link } from "react-router-dom";

/** The keypad mark: nine keys, the confirm key in the accent. */
export function LogoMark({ size = 36 }: { size?: number }) {
  const dots = [9, 16, 23];
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="#000" />
      {dots.flatMap((cy) =>
        dots.map((cx) => (
          <circle
            key={`${cx}-${cy}`}
            cx={cx}
            cy={cy}
            r="2.4"
            fill={cx === 16 && cy === 23 ? "var(--accent)" : "var(--inverse-text)"}
          />
        )),
      )}
    </svg>
  );
}

export function Logo({ to = "/", label = "Klikn home" }: { to?: string; label?: string }) {
  return (
    <Link to={to} className="logo" aria-label={label}>
      <LogoMark />
      <span className="logo__word" aria-hidden="true">
        Klikn
      </span>
    </Link>
  );
}
