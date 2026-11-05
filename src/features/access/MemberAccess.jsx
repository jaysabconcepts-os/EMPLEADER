import { useEffect, useState } from "react";
import { call } from "../messaging/api";
import { supabase } from "../../supabase";
import { requestInvitationEmail } from "../platform/invitationEmail.mjs";
import "../messaging/Messages.css";

export function CommunityAccessSettings({ workspace, community, onSaved }) {
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    call("em_get_community_settings", { p_community: community.id })
      .then((data) => {
        if (active) setSettings(data);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [community.id]);
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await call("em_set_community_settings", {
        p_workspace: workspace.id,
        p_community: community.id,
        p_settings: settings,
      });
      setNotice("Access settings saved. Member records are preserved.");
      onSaved?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="access-settings">
      <h2>Member access settings</h2>
      <p>
        Members remain managed records until they accept a valid invitation.
        Login access does not grant leadership privileges.
      </p>
      {error && (
        <p role="alert" className="message-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {settings && (
        <form onSubmit={save}>
          <label>
            Member access
            <select
              value={settings.mode}
              onChange={(event) =>
                setSettings((previous) => ({
                  ...previous,
                  mode: event.target.value,
                }))
              }
            >
              <option value="managed">Managed members only</option>
              <option value="invitation">Invitation-based member access</option>
            </select>
          </label>
          <fieldset>
            <legend>Member permissions</legend>
            {[
              ["view_info", "View community information"],
              ["view_announcements", "View permitted announcements"],
              ["view_activities", "View permitted activities"],
              ["can_reply", "Create posts and send replies"],
            ].map(([key, label]) => (
              <label className="permission-option" key={key}>
                <input
                  type="checkbox"
                  checked={settings[key]}
                  onChange={(event) =>
                    setSettings((previous) => ({
                      ...previous,
                      [key]: event.target.checked,
                    }))
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>
          <p>
            Switching to managed-only mode blocks member access while retaining
            access history.
          </p>
          <button className="primary-button" disabled={busy}>
            {busy ? "Saving…" : "Save access settings"}
          </button>
        </form>
      )}
    </section>
  );
}

export default function MemberAccess({ member, community }) {
  const [record, setRecord] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [permissions, setPermissions] = useState(null);
  useEffect(() => {
    let active = true;
    call("em_get_member_access", { p_member: member.id })
      .then((data) => {
        if (active) {
          setRecord(data);
          setPermissions(data.permissions);
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [member.id, revision]);
  async function act(action) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    setLink("");
    try {
      const data = await call("em_change_member_access", {
        p_member: member.id,
        p_action: action,
        p_permissions: permissions,
      });
      let emailNotice = "";
      if (data.token) {
        const url = new URL(window.location.href);
        url.search = "";
        url.hash = `invite=${data.token}`;
        setLink(url.toString());
        const delivery = await requestInvitationEmail(supabase.auth, {
          email: member.email,
          token: data.token,
          kind: "invite",
          origin: window.location.origin,
          pathname: window.location.pathname,
        });
        emailNotice = delivery.requested
          ? " A sign-in email was requested. Delivery depends on your Auth provider limits."
          : ` Auth email could not be requested: ${delivery.error}. Share the link privately.`;
      }
      setNotice(
        (data.token
          ? "Invitation created. Share the secure link only with the invited member."
          : data.notice) + emailNotice,
      );
      setRevision((value) => value + 1);
      window.dispatchEvent(new Event("empleader-access-changed"));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const labels = {
    none: "No Access",
    pending: "Invitation Pending",
    granted: "Access Granted",
    revoked: "Access Revoked",
    expired: "Invitation Expired",
  };
  return (
    <section className="member-access">
      <div className="card-heading">
        <h3>Platform access</h3>
        <span className={`access-badge access-${record?.status || "none"}`}>
          {record?.status === "granted" && record.permissions && !Object.values(record.permissions).some(Boolean)
            ? "Registered · awaiting permissions"
            : record ? labels[record.status] : "Checking access…"}
        </span>
      </div>
      <p>
        Access applies only to {community.name}. Revocation keeps this member’s
        profile and history.
      </p>
      {error && (
        <p role="alert" className="message-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {record?.status === "granted" && record.permissions && !Object.values(record.permissions).some(Boolean) && (
        <p>This account is linked, but community content is restricted. Select the permissions below and save to grant access. Community-wide settings also apply.</p>
      )}
      {record?.expires_at && (
        <small>
          Invitation expires: {new Date(record.expires_at).toLocaleString()}
        </small>
      )}
      {record && (
        <>
          <div className="composer-actions">
            {record.status !== "granted" && (
              <button
                type="button"
                className="primary-button"
                disabled={busy || !member.email}
                onClick={() => act("invite")}
              >
                {record.status === "pending" || record.status === "expired"
                  ? "Resend invitation"
                  : "Grant access"}
              </button>
            )}
            {record.status === "pending" && (
              <button
                type="button"
                className="message-secondary"
                disabled={busy}
                onClick={() => act("cancel")}
              >
                Cancel invitation
              </button>
            )}
            {record.status === "granted" && (
              <button
                type="button"
                className="message-secondary"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      `Revoke platform access to ${community.name}? The member profile will be preserved.`,
                    )
                  )
                    act("revoke");
                }}
              >
                Revoke access
              </button>
            )}
          </div>
          {!member.email && (
            <p>
              Add an email address to invite this member. Acceptance requires
              the same verified email.
            </p>
          )}
          {permissions && (
            <fieldset>
              <legend>Individual permissions</legend>
              {[
                ["view_info", "View community information"],
                ["view_announcements", "Read messages and announcements"],
                ["view_activities", "View activities"],
                ["can_reply", "Permit community posts and message replies"],
              ].map(([key, label]) => (
                <label className="permission-option" key={key}>
                  <input
                    type="checkbox"
                    checked={permissions[key]}
                    onChange={(event) =>
                      setPermissions((previous) => ({
                        ...previous,
                        [key]: event.target.checked,
                      }))
                    }
                  />
                  {label}
                </label>
              ))}
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => act("permissions")}
              >
                Save permissions
              </button>
            </fieldset>
          )}
          <small>
            Community: {community.name}. Community settings also limit these
            permissions.
          </small>
        </>
      )}
      {link && (
        <div className="invitation-link">
          <label>
            Secure invitation link
            <input
              readOnly
              value={link}
              onFocus={(event) => event.target.select()}
            />
          </label>
          <p>
            Share this link privately with the member. It expires in 48 hours
            and can be used once. Use the status above to check whether a
            sign-in email was requested. No SMS is sent.
          </p>
          <button
            type="button"
            className="text-button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setNotice(
                  "Invitation link copied. Share it privately with the intended member.",
                );
              } catch {
                setError("Select the invitation link and copy it manually.");
              }
            }}
          >
            Copy invitation link
          </button>
        </div>
      )}
    </section>
  );
}
