import EngagementMethodology from "../activities/EngagementMethodology";
import Demonstration from "../activities/Demonstration";
import { useEffect, useState } from "react";
import { call } from "../messaging/api";
import { supabase } from "../../supabase";
import { requestInvitationEmail } from "./invitationEmail.mjs";
import { CommunityAccessSettings } from "../access/MemberAccess";
import { useReload } from "./hooks";
import RegistrationLink from "./RegistrationLink";
import CommunityAvatarSettings from "./CommunityAvatarSettings.jsx";
export default function CommunitySettings({ community, user, onSaved }) {
  const [name, setName] = useState(community.name),
    [description, setDescription] = useState(community.description || ""),
    [portal, setPortal] = useState(null),
    [email, setEmail] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [link, setLink] = useState(""),
    [busy, setBusy] = useState(false),
    [admins, setAdmins] = useState(null);
  const [revision, reload] = useReload();
  const owner = community.role === "owner";
  useEffect(() => {
    let active = true;
    if (!owner) return;
    call("em_admin_overview", { p_community: community.id })
      .then((data) => {
        if (active) setAdmins(data);
      })
      .catch((error) => {
        if (active) setError(error.message);
      });
    return () => {
      active = false;
    };
  }, [community.id, owner, revision]);
  async function run(action) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      reload();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  async function save(e) {
    e.preventDefault();
    await run(async () => {
      await call("em_update_community", {
        p_community: community.id,
        p_name: name,
        p_description: description,
        p_portal: portal ?? community.member_portal_enabled,
      });
      setPortal(null);
      setNotice("Community updated. Existing member records are retained.");
      onSaved();
    });
  }
  async function invite(e) {
    e.preventDefault();
    await run(async () => {
      const token = await call("em_admin_invite", {
        p_community: community.id,
        p_email: email,
      });
      const url = new URL(window.location.origin + window.location.pathname);
      url.hash = `admin_invite=${token}`;
      setLink(url.toString());
      const delivery = await requestInvitationEmail(supabase.auth, {
        email,
        token,
        kind: "admin_invite",
        origin: window.location.origin,
        pathname: window.location.pathname,
      });
      setEmail("");
      setNotice(
        delivery.requested
          ? "Administrator invitation created. Check the invited inbox for a Supabase sign-in link. Email delivery is subject to your Auth provider limits."
          : `Invitation created, but Auth could not request the email: ${delivery.error}. Share the secure link privately.`,
      );
    });
  }
  return (
    <section className="platform-section community-settings">
      <h1>Community settings</h1>
      {error && (
        <p role="alert" className="message-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="message-notice">
          {notice}
        </p>
      )}
      <CommunityAvatarSettings key={`logo-${community.id}`} community={community} onSaved={onSaved} />
      <form className="platform-card platform-form" onSubmit={save}>
        <fieldset disabled={busy}>
          <legend>Community details</legend>
          <label>
            Name
            <input
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Description
            <textarea
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label className="check-label">
            <input
              type="checkbox"
              checked={portal ?? community.member_portal_enabled}
              onChange={(e) => setPortal(e.target.checked)}
            />
            Allow members to access this community?
          </label>
          <button className="primary-button">Save community</button>
        </fieldset>
      </form>
      <div className="platform-card">
        <CommunityAccessSettings
          community={community}
          workspace={{ id: community.workspace_id, name: community.name }}
          onSaved={() => {
            setPortal(null);
            onSaved();
          }}
        />
      </div>
      <RegistrationLink key={`registration-${community.id}`} community={community} />
      <section className="platform-card">
        <h2>Members &amp; Administrators</h2>
        <p>
          Member access is managed in the Members tab. Administrators can manage
          only this community. Leadership role labels do not grant account
          access.
        </p>
        {!owner ? (
          <p>Only the community owner can invite or revoke administrators.</p>
        ) : (
          <>
            <form className="platform-form" onSubmit={invite}>
              <label>
                Administrator email
                <input
                  required
                  type="email"
                  value={email}
                  disabled={busy}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <button disabled={busy} className="primary-button">
                Invite administrator by email
              </button>
            </form>
            {link && (
              <div className="invitation-link">
                <label>
                  Secure administrator invitation
                  <input
                    readOnly
                    value={link}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
                <p>
                  Valid for 48 hours. Acceptance requires this email to be
                  verified.
                </p>
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(link);
                      setNotice("Invitation link copied.");
                    } catch {
                      setError("Select the link and copy it manually.");
                    }
                  }}
                >
                  Copy invitation
                </button>
              </div>
            )}
            {!admins && <p>Loading administrators…</p>}
            {admins?.administrators.map((a) => (
              <div className="admin-row" key={a.user_id}>
                <span>
                  {a.email}
                  <small>{a.role}</small>
                </span>
                {a.role === "administrator" && a.user_id !== user.id && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Revoke administrator access for ${a.email}?`,
                        )
                      )
                        run(async () => {
                          await call("em_revoke_administrator", {
                            p_community: community.id,
                            p_user: a.user_id,
                            p_invitation: null,
                          });
                          setNotice("Administrator access revoked.");
                          onSaved();
                        });
                    }}
                  >
                    Revoke access
                  </button>
                )}
              </div>
            ))}
            {admins?.invitations.map((i) => (
              <div className="admin-row" key={i.id}>
                <span>
                  {i.email}
                  <small>
                    Pending · expires {new Date(i.expires_at).toLocaleString()}
                  </small>
                </span>
                <button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await call("em_revoke_administrator", {
                        p_community: community.id,
                        p_user: null,
                        p_invitation: i.id,
                      });
                      setNotice("Invitation cancelled.");
                      setLink("");
                    })
                  }
                >
                  Cancel invitation
                </button>
              </div>
            ))}
          </>
        )}
      </section>
      <EngagementMethodology />
      <details className="platform-card"><summary>Verification tools and data sources</summary><Demonstration community={community} /></details>
    </section>
  );
}
