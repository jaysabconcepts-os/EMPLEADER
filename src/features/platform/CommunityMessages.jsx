import ProfileAvatar from "./ProfileAvatar";
import { useEffect, useState } from "react";
import { call } from "../messaging/api";
import { supabase } from "../../supabase";
import { readAll } from "../../data/readAll.mjs";
import { checkInboxRecipients, inboxMessageStatus } from "./inboxDelivery.mjs";
import ConversationThread from "../messaging/ConversationThread";
import AudiencePicker from "./AudiencePicker";
import { useAudience, useReload } from "./hooks";
import { TEMPLATES } from "../messaging/model.mjs";
const empty = () => ({
  id: null,
  subject: "",
  body: "",
  audience: "members",
  ids: [],
  scheduledAt: "",
});
export default function CommunityMessages({ community, manager, onManageAccess, initialConversationId = "", embedded = false }) {
  const [data, setData] = useState(null),
    [selected, setSelected] = useState(initialConversationId),
    [draft, setDraft] = useState(empty),
    [reply, setReply] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [revision, reload] = useReload();
  const audience = useAudience(community.id, manager);
  useEffect(() => {
    let active = true;
    const load = () =>
      call("em_community_inbox", { p_community: community.id })
        .then((result) => {
          if (active) {
            setData(result);
            setError("");
            setSelected((id) =>
              result.conversations.some((c) => c.id === id) ? id : "",
            );
          }
        })
        .catch((error) => {
          if (active) {
            setData(null);
            setSelected("");
            setError(error.message);
          }
        });
    load();
    const timer = setInterval(reload, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [community.id, revision, reload]);
  async function act(name, args) {
    if (busy) return false;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (name === "em_community_message" && args.p_action === "send") {
        let members = audience.members;
        if (args.p_audience === "members") members = members.filter((m) => args.p_ids.includes(m.id));
        if (args.p_audience === "groups") {
          const { data: links, error } = await readAll(supabase.from("group_members").select("member_id").in("group_id", args.p_ids));
          if (error) throw error;
          const ids = new Set((links || []).map((link) => link.member_id));
          members = members.filter((m) => ids.has(m.id));
        }
        if (audience.error) throw new Error("Refresh the member list before sending.");
        await checkInboxRecipients(community.id, members.map((m) => m.id), call);
      }
      const result = await call(name, args);
      setNotice(result?.notice || "Saved.");
      reload();
      window.dispatchEvent(new Event("empleader-messages-changed"));
      return result || true;
    } catch (error) {
      setError(error.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function publish(action) {
    if (
      action === "schedule" &&
      (!draft.scheduledAt || new Date(draft.scheduledAt) <= new Date())
    ) {
      setError("Choose a valid future schedule date.");
      return;
    }
    if (
      !draft.body.trim() || !draft.ids.length
    ) {
      setError("Enter a message and select an audience.");
      return;
    }
    const result = await act("em_community_message", {
      p_community: community.id,
      p_subject: draft.subject,
      p_body: draft.body,
      p_audience: draft.audience,
      p_ids: draft.ids,
      p_action: action,
      p_message: draft.id,
      p_scheduled_at:
        action === "schedule"
          ? new Date(draft.scheduledAt).toISOString()
          : null,
    });
    if (result) {
      setDraft(action === "draft" ? { ...draft, id: result.id } : empty());
    }
  }
  const conversation = data?.conversations.find((c) => c.id === selected);
  return (
    <section className={`messages-page ${manager ? "" : "member-messages"}`}>
      <div className="page-heading">
        {!embedded && <div>
          <div className="eyebrow">MESSAGES</div>
          <h1>{manager ? community.name : "Your messages"}</h1>
          <p>{manager ? "Messages and community announcements." : `${community.name} · Messages and announcements shared with you.`}</p>
        </div>}
        <button onClick={reload}>Refresh</button>
        {manager && (
          <button
            className="primary-button"
            onClick={() => {
              setSelected("");
              setDraft(empty());
            }}
          >
            ＋ New message
          </button>
        )}
      </div>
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
      {audience.error && <p role="alert">{audience.error}</p>}
      <div className="messaging-layout">
        <aside className="conversation-panel">
          <h2>{manager ? "Conversations" : "Your inbox"}</h2>
          {!data && !error && <p>Loading conversations…</p>}
          {data && !data.conversations.length && <p>{manager ? "No conversations yet." : "Your inbox is clear. Messages and community announcements will appear here."}</p>}
          {data?.conversations.map((c) => (
            <button
              className={`conversation-item ${selected === c.id ? "selected" : ""}`}
              key={c.id}
              aria-pressed={selected === c.id}
              onClick={() => {
                setSelected(c.id);
                setReply("");
                act("em_mark_conversation_read", { p_conversation: c.id });
              }}
            >
              <ProfileAvatar name={manager ? c.member_name : community.name} image={manager ? c.member_image : community.avatar?.value} />
              <span>
                <strong>{manager ? c.member_name : community.name}</strong>
                <small>{c.preview || "Open conversation"}</small>
              </span>
              {c.unread > 0 && <span className="unread-count">{c.unread}</span>}
            </button>
          ))}
        </aside>
        <div className="message-composer">
          {conversation ? (
            <>
              <h2>{manager ? conversation.member_name : community.name}</h2>
              <ConversationThread
                key={conversation.id}
                conversationId={conversation.id}
                communityName={community.name}
                revision={revision}
              />
              {conversation.can_reply ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (busy || !reply.trim()) return;
                    const ok = await act("em_reply", {
                      p_conversation: conversation.id,
                      p_body: reply,
                    });
                    if (ok) setReply("");
                  }}
                >
                  <label>
                    Reply
                    <textarea
                      value={reply}
                      required
                      maxLength={10000}
                      onChange={(e) => setReply(e.target.value)}
                    />
                  </label>
                  <button
                    disabled={busy || !reply.trim()}
                    className="primary-button"
                  >
                    Send reply
                  </button>
                </form>
              ) : (
                <p className="member-reply-notice">You can read this conversation. Your leader can enable replies for you.</p>
              )}
            </>
          ) : manager ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                publish("send");
              }}
            >
              <fieldset disabled={busy || !data}>
                <legend>{draft.id ? "Edit draft" : "Compose message"}</legend>
                <label>
                  Template
                  <select
                    value=""
                    onChange={(event) => {
                      const template = TEMPLATES[Number(event.target.value)];
                      if (template)
                        setDraft({
                          ...draft,
                          subject: template.subject,
                          body: template.body,
                        });
                    }}
                  >
                    <option value="" disabled>
                      Choose a template
                    </option>
                    {TEMPLATES.map((template, index) => (
                      <option key={template.name} value={index}>
                        {template.name}
                      </option>
                    ))}
                  </select>
                </label>
                <AudiencePicker
                  {...audience}
                  privateOnly
                  value={draft.audience}
                  ids={draft.ids}
                  onChange={(value, ids) =>
                    setDraft({ ...draft, audience: value, ids })
                  }
                />
                <label>
                  Subject
                  <input
                    maxLength={200}
                    value={draft.subject}
                    onChange={(e) =>
                      setDraft({ ...draft, subject: e.target.value })
                    }
                  />
                </label>
                <label>
                  Message
                  <textarea
                    required
                    maxLength={10000}
                    value={draft.body}
                    onChange={(e) =>
                      setDraft({ ...draft, body: e.target.value })
                    }
                  />
                </label>
                <label>
                  Schedule (stored only; automatic delivery is unavailable)
                  <input
                    type="datetime-local"
                    value={draft.scheduledAt}
                    onChange={(event) =>
                      setDraft({ ...draft, scheduledAt: event.target.value })
                    }
                  />
                </label>
                <div className="composer-actions">
                  <button type="button" onClick={() => publish("draft")}>
                    Save draft
                  </button>
                  <button
                    type="button"
                    disabled={!draft.scheduledAt}
                    onClick={() => publish("schedule")}
                  >
                    Save inactive schedule
                  </button>
                  <button className="primary-button">Send message</button>
                </div>
              </fieldset>
            </form>
          ) : (
            <div className="member-message-placeholder"><h2>Read your messages</h2><p>Choose a conversation from your inbox to view messages and announcements. When replies are permitted, you can respond here.</p></div>
          )}
        </div>
      </div>
      {manager && data && (
        <section className="platform-card">
          <h2>Recent messages</h2>
          {data.messages.map((m) => (
            <article className="message-history-row" key={m.id}>
              <div>
                <strong>{m.subject || "Community message"}</strong>
                <p>{m.body}</p>
                <small>
                  {new Date(m.created_at).toLocaleString()} ·{" "}
                  {inboxMessageStatus(m.status)}
                </small>
              </div>
              {m.status === "delivery_unavailable" && onManageAccess && <button onClick={onManageAccess}>Review member access</button>}
              {["draft", "scheduled", "delivery_unavailable"].includes(m.status) && (
                <button
                  onClick={() => {
                    setSelected("");
                    setDraft({
                      id:
                        m.status === "draft" && m.community_id === community.id
                          ? m.id
                          : null,
                      subject: m.subject,
                      body: m.body,
                      audience: "members",
                      ids: m.audience_type === "members" ? m.audience_ids || [] : [],
                      scheduledAt: "",
                    });
                  }}
                >
                  {m.status === "draft" && m.community_id === community.id
                    ? "Edit draft"
                    : m.status === "delivery_unavailable" ? "Copy to resend" : "Copy into this community"}
                </button>
              )}
            </article>
          ))}
        </section>
      )}
    </section>
  );
}
