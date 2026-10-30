export default function AudiencePicker({
  value,
  ids,
  onChange,
  members = [],
  groups = [],
  privateOnly = false,
}) {
  const choices = value === "groups" ? groups : members;
  return (
    <fieldset>
      <legend>Audience</legend>
      <label>
        Send to
        <select value={value} onChange={(e) => onChange(e.target.value, [])}>
          {!privateOnly && <option value="community">Entire community</option>}
          {!privateOnly && <option value="groups">Specific groups</option>}
          <option value="members">Individual members</option>
        </select>
      </label>
      {value !== "community" && (
        <div className="audience-choices">
          {choices.map((item) => (
            <label key={item.id}>
              <input
                type="checkbox"
                checked={ids.includes(item.id)}
                onChange={(e) =>
                  onChange(
                    value,
                    e.target.checked
                      ? [...ids, item.id]
                      : ids.filter((id) => id !== item.id),
                  )
                }
              />
              {item.name || item.full_name}
            </label>
          ))}
          {!choices.length && (
            <p>No {value} available. Add them in this community first.</p>
          )}
        </div>
      )}
    </fieldset>
  );
}
