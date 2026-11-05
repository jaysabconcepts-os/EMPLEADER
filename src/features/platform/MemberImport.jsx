import { useState } from "react";
import { call } from "../messaging/api";
import { parseMemberCSV } from "./model.mjs";
export default function MemberImport({ community, onComplete }) {
  const [rows, setRows] = useState([]),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  async function choose(event) {
    setRows([]);
    setError("");
    setNotice("");
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 1024 * 1024)
        throw new Error("Choose a CSV smaller than 1 MB.");
      setRows(parseMemberCSV(await file.text()));
    } catch (error) {
      setError(error.message);
    }
    event.target.value = "";
  }
  async function submit() {
    if (busy || !rows.length) return;
    setBusy(true);
    setError("");
    try {
      const result = await call("em_import_members", {
        p_community: community.id,
        p_rows: rows,
      });
      setNotice(
        `${result.inserted} members imported; ${result.skipped} existing email addresses skipped.`,
      );
      setRows([]);
      onComplete();
      window.dispatchEvent(new Event("empleader-members-changed"));
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="platform-card">
      <h2>Import members</h2>
      <p>
        Upload a CSV with headers
        full_name,email,phone,date_joined,date_of_birth,birthday_month,birthday_day,birthday_opted_in. Dates use YYYY-MM-DD. Birth year is optional: use birthday_month and birthday_day. Consent defaults to false; use true only with explicit member consent. Phone numbers use digits only, optionally starting with +.
        Up to 500 rows; existing community emails are skipped. Review before
        importing.
      </p>
      <label>
        Choose CSV
        <input
          type="file"
          accept=".csv,text/csv"
          disabled={busy}
          onChange={choose}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {rows.length > 0 && (
        <>
          <p>
            {rows.length} members ready for {community.name}.
          </p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Phone</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 10).map((r, i) => (
                  <tr key={i}>
                    <td>{r.full_name}</td>
                    <td>{r.email}</td>
                    <td>{r.phone}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button disabled={busy} onClick={submit}>
            {busy ? "Importing…" : "Import reviewed members"}
          </button>
          <button disabled={busy} onClick={() => setRows([])}>
            Cancel
          </button>
        </>
      )}
    </section>
  );
}
