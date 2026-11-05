import { useState } from "react";
export default function AudiencePicker({ value, ids, onChange, members = [], groups = [], privateOnly = false }) {
  const [query, setQuery] = useState("");
  const choices = value === "groups" ? groups : members;
  const name = item => item.name || item.full_name || "Unnamed member";
  const search = query.trim().toLocaleLowerCase();
  const visible = choices.filter(item => name(item).toLocaleLowerCase().includes(search));
  const selected = choices.filter(item => ids.includes(item.id));
  return <fieldset className="audience-picker">
    <legend>Audience</legend>
    <label>Send to
      <select value={value} onChange={e => { setQuery(""); onChange(e.target.value, []); }}>
        {!privateOnly && <option value="community">Entire community</option>}
        {!privateOnly && <option value="groups">Specific groups</option>}
        <option value="members">Individual members</option>
      </select>
    </label>
    {value !== "community" && <>
      <label>{value === "groups" ? "Search groups" : "Search members"}
        <input type="search" value={query} placeholder={value === "groups" ? "Search by group name…" : "Search by member name…"} onChange={e => setQuery(e.target.value)} />
      </label>
      {!!selected.length && <div className="audience-selected" aria-label="Selected recipients">{selected.map(item => <button type="button" key={item.id} aria-label={`Remove ${name(item)}`} onClick={() => onChange(value, ids.filter(id => id !== item.id))}>{name(item)} <span aria-hidden="true">×</span></button>)}</div>}
      <p className="audience-result-count" role="status">{visible.length} {value === "groups" ? "groups" : "members"} · {ids.length} selected</p>
      <div className="audience-choices">
        {visible.map(item => <label key={item.id}><input type="checkbox" checked={ids.includes(item.id)} onChange={e => onChange(value, e.target.checked ? [...ids, item.id] : ids.filter(id => id !== item.id))} />{name(item)}</label>)}
        {!choices.length ? <p>No {value} available. Add them in this community first.</p> : !visible.length && <p>No matching {value === "groups" ? "groups" : "members"}.</p>}
      </div>
    </>}
  </fieldset>;
}
