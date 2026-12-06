import { networkIcons } from "./networkIcons";
import { networks, type Network } from "./networks";

export function NetworkPicker({ label, value, onChange, disabled }: {
  label: string; value: Network; onChange: (v: Network) => void; disabled?: boolean;
}) {
  return <div className="field">
    <strong>{label}</strong>
    <div className="wrap-row" role="group" aria-label={label}>
      {(Object.keys(networks) as Network[]).map(key => <button key={key} type="button"
        className="chip" aria-pressed={value === key} disabled={disabled} onClick={() => onChange(key)}
        style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 40 }}>
        <img alt="" src={networkIcons[key]} width="20" height="20" />{networks[key].name}
      </button>)}
    </div>
  </div>;
}
