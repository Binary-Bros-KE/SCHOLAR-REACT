import type { ReactNode } from "react";
import { Icon } from "./Icon";
import { toneStyle, type Tone } from "../lib/tones";

// The app's shared card. "solid" fills with the tone (stats, highlights);
// "soft" tints the surface and adds a tone stripe (lists of records).
export function Card({
  tone = "blue",
  variant = "soft",
  as: Tag = "article",
  className = "",
  children,
  ...rest
}: {
  tone?: Tone;
  variant?: "solid" | "soft";
  as?: "article" | "li" | "section" | "div";
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
}) {
  return (
    <Tag
      className={`card card-${variant} ${className}`}
      style={toneStyle(tone)}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function StatCard({
  tone,
  icon,
  label,
  value,
  note,
  size = "large",
}: {
  tone: Tone;
  icon: string;
  label: string;
  value: ReactNode;
  note?: ReactNode;
  // "large" for dashboards; "compact" is a short strip for summaries above a page's content.
  size?: "large" | "compact";
}) {
  // Long text (a course name, say) gets a smaller, wrapping style; figures stay large.
  const text = typeof value === "string" && value.length > 14;
  return (
    <Card tone={tone} variant="solid" className={`stat-card stat-card-${size}`}>
      <span className="stat-card-icon" aria-hidden="true">
        <Icon name={icon} size={size === "compact" ? 16 : 18} />
      </span>
      <span className="stat-card-label">{label}</span>
      <strong
        className={text ? "stat-card-value is-text" : "stat-card-value"}
        title={text ? value : undefined}
      >
        {value}
      </strong>
      {note && <span className="stat-card-note">{note}</span>}
    </Card>
  );
}

export function StatCards({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <section className="stat-cards" aria-label={label}>
      {children}
    </section>
  );
}
