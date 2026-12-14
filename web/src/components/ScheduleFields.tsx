import { FREQUENCIES, type Frequency, type ScheduleBody } from "@/lib/saved";

/** How often, from when, and whether to email it. */
export function ScheduleFields({
  value,
  onChange,
  canEmail,
}: {
  value: ScheduleBody;
  onChange: (value: ScheduleBody) => void;
  /** Off when the server has no way to send email. */
  canEmail: boolean;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="block">
        <span className="input-label">How often</span>
        <select
          className="input"
          value={value.frequency}
          onChange={(e) => onChange({ ...value, frequency: e.target.value as Frequency })}
        >
          {FREQUENCIES.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="input-label">Next invoice on</span>
        <input
          type="date"
          required
          className="input"
          value={value.starts_on}
          onChange={(e) => onChange({ ...value, starts_on: e.target.value })}
        />
      </label>
      {canEmail && (
        <label className="block">
          <span className="input-label">Email it to (optional)</span>
          <input
            type="email"
            className="input"
            placeholder="Leave blank to send it yourself"
            value={value.email_to ?? ""}
            onChange={(e) => onChange({ ...value, email_to: e.target.value || null })}
          />
        </label>
      )}
    </div>
  );
}
