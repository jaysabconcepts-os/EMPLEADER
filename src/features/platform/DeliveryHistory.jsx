export default function DeliveryHistory({ state, busy, onDispatch }) {
  const jobs = state.jobs?.filter((j) => j.channel === "email") || [];
  return <section className="platform-card">
    <h2>Email delivery</h2>
    {!state.channels?.includes("email") && <p>Email sending is awaiting administrator setup. Member inbox is available now.</p>}
    {(!!state.pending || jobs.some((j) => j.status === "processing")) && <button disabled={busy} onClick={onDispatch}>{busy ? "Sending emails…" : "Continue sending emails"}</button>}
    {jobs.map((j) => <div className="delivery-row" key={j.id}><span>{j.full_name}</span><span>{j.status === "accepted" ? "Submitted to email provider" : j.status === "skipped" ? "Not sent · check address or email preference" : j.status}</span>{j.last_error && <small>{j.last_error}</small>}</div>)}
  </section>;
}
