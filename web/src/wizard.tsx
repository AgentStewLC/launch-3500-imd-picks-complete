/**
 * V16.2: the Live Swarm mascot. An original green frog wizard with a long white beard at futuristic emerald sports
 * computers (drawn here as inline SVG; no third-party character art). It is decoration only: `state` comes from the
 * verified Intake/Explorer status the caller already holds, and the figure never shows progress, counts or agents.
 * Under prefers-reduced-motion every animation stops (styles.css).
 */
import { useT } from "./i18n";

export type WizardState = "waiting" | "researching" | "delivered" | "refused";
const CAPTION: Record<WizardState, string> = {
  waiting: "Waiting for the Swarm to accept the job",
  researching: "The Swarm is researching",
  delivered: "Report delivered",
  refused: "The Swarm refused this job",
};

export function FrogWizard({ state, size = 168 }: { state: WizardState; size?: number }) {
  const t = useT();
  return (
    <figure className={`wizard wz-${state}`} aria-label={t("Decorative illustration. Status: {s}", { s: t(CAPTION[state]) })}>
      <svg viewBox="0 0 240 200" width={size} height={size * 200 / 240} aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="wz-screen" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#0B3B2E" /><stop offset="1" stopColor="#052018" /></linearGradient>
          <linearGradient id="wz-skin" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#6FCF5A" /><stop offset="1" stopColor="#3E9A3A" /></linearGradient>
        </defs>
        {/* desk and two screens */}
        <rect x="6" y="150" width="228" height="12" rx="4" fill="#0E2A22" />
        <g className="wz-screens">
          <rect x="12" y="78" width="70" height="56" rx="6" fill="url(#wz-screen)" stroke="#40E5AC" strokeWidth="2" />
          <polyline className="wz-chart" points="18,122 30,112 42,116 54,100 66,104 76,90" fill="none" stroke="#40E5AC" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="158" y="78" width="70" height="56" rx="6" fill="url(#wz-screen)" stroke="#40E5AC" strokeWidth="2" />
          <circle className="wz-ball" cx="193" cy="106" r="11" fill="none" stroke="#B9F6DC" strokeWidth="2" />
          <path d="M182 106h22M193 95v22" stroke="#B9F6DC" strokeWidth="1.5" />
          <rect x="40" y="134" width="14" height="16" fill="#0E2A22" /><rect x="186" y="134" width="14" height="16" fill="#0E2A22" />
        </g>
        {/* robe */}
        <path d="M84 150 Q90 104 120 100 Q150 104 156 150 Z" fill="#1E3A8A" />
        <path d="M96 150 L104 118 M144 150 L136 118" stroke="#FACC15" strokeWidth="2" opacity=".7" />
        {/* head */}
        <g className="wz-head">
          <ellipse cx="120" cy="80" rx="34" ry="26" fill="url(#wz-skin)" />
          <circle cx="104" cy="60" r="12" fill="url(#wz-skin)" /><circle cx="136" cy="60" r="12" fill="url(#wz-skin)" />
          <circle cx="104" cy="60" r="8" fill="#fff" /><circle cx="136" cy="60" r="8" fill="#fff" />
          <circle className="wz-eye" cx="106" cy="61" r="4" fill="#111" /><circle className="wz-eye" cx="138" cy="61" r="4" fill="#111" />
          <path d="M100 86 Q120 94 140 86" stroke="#2C6B2A" strokeWidth="3" fill="none" strokeLinecap="round" />
          {/* long white beard */}
          <path className="wz-beard" d="M98 88 Q100 132 120 146 Q140 132 142 88 Q120 100 98 88 Z" fill="#F4F4F0" />
          {/* hat */}
          <path d="M86 52 L120 6 L154 52 Z" fill="#1E3A8A" /><ellipse cx="120" cy="52" rx="40" ry="7" fill="#172E6E" />
          <path d="M112 28 l3 6 6 1 -5 4 1 6 -5 -3 -5 3 1 -6 -5 -4 6 -1 z" fill="#FACC15" />
        </g>
        {/* hands on keys */}
        <ellipse className="wz-hand l" cx="98" cy="146" rx="9" ry="5" fill="#4FAE45" />
        <ellipse className="wz-hand r" cx="142" cy="146" rx="9" ry="5" fill="#4FAE45" />
        <g className="wz-sparks" fill="#40E5AC"><circle cx="70" cy="40" r="3" /><circle cx="176" cy="34" r="2.5" /><circle cx="196" cy="58" r="2" /></g>
      </svg>
      <figcaption className="fine">{t(CAPTION[state])}</figcaption>
    </figure>
  );
}
