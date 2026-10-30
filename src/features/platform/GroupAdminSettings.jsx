import { useEffect, useState } from "react";
import { call } from "../messaging/api";
export default function GroupAdminSettings({ group }) {
  const [members, setMembers] = useState(null), [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    call("em_group_admins", { p_group: group.id }).then((data) => { if (active) { setMembers(data); setError(""); } }).catch((e) => { if (active) { setMembers(null); setError(e.message); } });
    return () => { active = false; };
  }, [group.id, revision]);
  return <section className="platform-card group-admin-settings"><h3>Group administrators</h3>
    <p>Group admins can post and reply in {group.name} only. They need a verified account, active group membership and message access. They cannot manage other groups or community settings.</p>
    <p>The existing Group Leader label is separate from these message permissions.</p>
    {error && <p role="alert" className="message-error">{error}</p>}{notice && <p role="status">{notice}</p>}
    {!members && !error && <p role="status">Loading group administrators…</p>}
    {members?.map((member) => <div className="admin-row" key={member.member_id}><span>{member.name}<small>{member.assigned ? (member.message_access ? "Group administrator" : "Group administrator · message access disabled") : member.can_assign ? "Group member" : "Verified linked account required"}</small></span><button type="button" disabled={busy || !member.assigned && !member.can_assign} onClick={async () => {
      if (busy) return;
      setBusy(true); setError(""); setNotice("");
      try { await call("em_set_group_admin", { p_group: group.id, p_member: member.member_id, p_enabled: !member.assigned }); setNotice(member.assigned ? "Group administrator access revoked." : "Group administrator assigned."); setRevision((v) => v + 1); window.dispatchEvent(new Event("empleader-messages-changed")); }
      catch(e) { setError(e.message); } finally { setBusy(false); }
    }}>{member.assigned ? "Revoke group admin" : "Make group admin"}</button></div>)}
    {members?.length === 0 && <p>Add members to this group first.</p>}
  </section>;
}
