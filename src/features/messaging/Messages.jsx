import { useEffect, useState } from 'react';
import { call, loadMembers } from './api';
import { CHANNELS, TEMPLATES, initialMessage, validateMessage } from './model.mjs';
import './Messages.css';
import ConversationThread from './ConversationThread';
import { useAccess } from '../access/accessContext';

const channelName = channel => ({ in_app: 'Member inbox', email: 'Email', sms: 'SMS', whatsapp: 'WhatsApp' }[channel] || channel);
const date = value => value ? new Date(value).toLocaleString() : '—';

export default function Messages({ workspace, communities }) {
  const { canCompose } = useAccess();
  const [data, setData] = useState(null);
  const [members, setMembers] = useState([]);
  const [draft, setDraft] = useState(initialMessage);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    if (!canCompose) return () => { active = false; };
    const load = () => Promise.all([call('em_messaging_overview', { p_workspace: workspace.id }), loadMembers(workspace.id)])
      .then(([overview, people]) => { if (active) { setData(overview); setMembers(people); setSelected(previous => previous ? overview.conversations.find(c => c.id === previous.id) || null : null); setError(''); } })
      .catch(err => { if (active) { setData(null); setSelected(null); setError(err.message); } });
    load();
    const timer = window.setInterval(() => setRevision(value => value + 1), 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [workspace.id, revision, canCompose]);

  function update(key, value) { setDraft(previous => ({ ...previous, [key]: value })); }
  async function save(action) {
    if (busy || !canCompose) return;
    if (action === "send" && draft.channels.some(channel => channel !== "in_app")) { setError("External delivery is unavailable. Select Member inbox only to publish now, or save this as a draft."); return; }
    const invalid = validateMessage(draft, action);
    if (invalid) { setError(invalid); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await call('em_save_message', {
        p_workspace: workspace.id, p_message: draft.id, p_subject: draft.subject,
        p_body: draft.body, p_channels: draft.channels, p_recipient_type: draft.recipientType,
        p_recipients: draft.recipientIds, p_action: action,
        p_scheduled_at: action === 'schedule' ? new Date(draft.scheduledAt).toISOString() : null,
      });
      setDraft(previous => ({ ...previous, id: result.id }));
      setNotice(result.notice);
      setRevision(value => value + 1);
      window.dispatchEvent(new Event('empleader-messages-changed'));
      if (action !== 'draft') setDraft(initialMessage());
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function openConversation(conversation) {
    setSelected(conversation); setReply('');
    try { await call('em_mark_conversation_read', { p_conversation: conversation.id }); setRevision(value => value + 1); }
    catch (err) { setError(err.message); }
  }
  async function sendReply(event) {
    event.preventDefault(); if (busy || !canCompose || !selected) return; setBusy(true); setError('');
    try {
      await call('em_reply', { p_conversation: selected.id, p_body: reply });
      setReply(''); setRevision(value => value + 1);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  if (!canCompose) return <section className="directory-panel"><h1>Workspace messages</h1><p>New messages and broadcasts are managed by workspace owners and administrators. Your community records and invitation settings are available under Communities.</p></section>;
  const targetCount = members.filter(member => draft.recipientType === 'workspace' || (draft.recipientType === 'individual' ? draft.recipientIds.includes(member.id) : draft.recipientIds.includes(member.community_id))).length;
  const conversations = (data?.conversations || []).filter(item => `${item.member_name} ${item.preview || ''}`.toLowerCase().includes(search.toLowerCase()));
  return <section className="messages-page">
    <div className="page-heading"><div><div className="eyebrow">STAY CONNECTED</div><h1>Messages</h1><p>Conversations and updates, across your communities.</p></div>
      <button className="primary-button" onClick={() => { setDraft(initialMessage()); setSelected(null); setNotice(''); }}>＋ New message</button><button className="text-button" disabled={busy} onClick={() => setRevision(value => value + 1)}>Refresh inbox</button></div>
    <div className="message-availability"><strong>External delivery is unavailable.</strong> SMS, email and WhatsApp require approved server-side providers. Scheduling is saved but needs a delivery worker. Member inbox messages require granted access.</div>
    {error && <div role="alert" className="message-error">{error} <button className="text-button" onClick={() => setRevision(value => value + 1)}>Retry</button></div>}
    {notice && <p role="status" className="message-notice">{notice}</p>}
    <div className="messaging-layout">
      <aside className="conversation-panel"><h2>Conversations</h2><input aria-label="Search conversations" placeholder="Search conversations…" value={search} onChange={event => setSearch(event.target.value)} />
        {!data && !error && <p role="status">Loading conversations…</p>}
        {data && !conversations.length && <p>No conversations yet.</p>}
        {conversations.map(item => <button key={item.id} className={`conversation-item ${selected?.id === item.id ? 'selected' : ''}`} onClick={() => openConversation(item)}>
          <span className="conversation-avatar">{item.member_name?.slice(0, 1)}</span><span><strong>{item.member_name}</strong><small>{item.preview || 'Open conversation'}</small><time>{date(item.updated_at)}</time></span>{item.unread > 0 && <span className="unread-count" aria-label={`${item.unread} unread messages`}>{item.unread}</span>}
        </button>)}
      </aside>
      <div className="message-main">
        {selected && data ? <section className="message-composer"><div className="card-heading"><div><h2>{selected.member_name}</h2><p>Community conversation · member inbox</p></div><button className="text-button" onClick={() => setSelected(null)}>Compose new</button></div>
          <ConversationThread key={selected.id} conversationId={selected.id} revision={revision} />
          <form onSubmit={sendReply}><label htmlFor="leader-reply">Reply in member inbox</label><textarea id="leader-reply" value={reply} onChange={event => setReply(event.target.value)} maxLength={10000} required /><button className="primary-button" disabled={busy || !data || !reply.trim()}>Send reply</button></form>
        </section> : <section className="message-composer"><h2>{draft.id ? 'Edit draft' : 'Compose a message'}</h2>
          <form onSubmit={event => { event.preventDefault(); save('send'); }}><fieldset disabled={busy || !data}><legend>Message details</legend>
            <div className="composer-two-columns"><label>Recipients<select value={draft.recipientType} onChange={event => setDraft(previous => ({ ...previous, recipientType: event.target.value, recipientIds: [] }))}><option value="individual">Individual</option><option value="community">Communities</option><option value="workspace">Workspace broadcast</option></select></label>
              <label>Template<select defaultValue="" onChange={event => { const template = TEMPLATES[Number(event.target.value)]; if (template) setDraft(previous => ({ ...previous, subject: template.subject, body: template.body })); }}><option value="" disabled>Select a template</option>{TEMPLATES.map((item, index) => <option key={item.name} value={index}>{item.name}</option>)}</select></label></div>
            {draft.recipientType === 'individual' && <label>Member<select required value={draft.recipientIds[0] || ''} onChange={event => update('recipientIds', [event.target.value])}><option value="">Select a member</option>{members.map(item => <option key={item.id} value={item.id}>{item.full_name} · {communities.find(c => c.id === item.community_id)?.name || 'Community'}</option>)}</select></label>}
            {draft.recipientType === 'community' && <fieldset><legend>Choose communities</legend><div className="recipient-options">{communities.map(item => <label key={item.id}><input type="checkbox" checked={draft.recipientIds.includes(item.id)} onChange={event => update('recipientIds', event.target.checked ? [...draft.recipientIds, item.id] : draft.recipientIds.filter(id => id !== item.id))} />{item.name}</label>)}</div></fieldset>}
            {draft.recipientType === 'workspace' && <p>Recipients are resolved within this workspace when the message is sent. Channel eligibility and duplicate destinations are checked on the server.</p>}
            <p role="status">{targetCount} member records selected. Inbox delivery requires accepted access and enabled announcements; eligibility is checked again when publishing.</p>
            <fieldset><legend>Delivery channels</legend><div className="channel-options">{CHANNELS.map(channel => <label key={channel}><input type="checkbox" disabled={channel !== "in_app" && !draft.channels.includes(channel)} checked={draft.channels.includes(channel)} onChange={event => update('channels', event.target.checked ? [...draft.channels, channel] : draft.channels.filter(value => value !== channel))} />{channelName(channel)}{channel !== 'in_app' && <small>Unavailable</small>}</label>)}</div></fieldset>
            <label>Subject<input value={draft.subject} onChange={event => update('subject', event.target.value)} required={draft.channels.includes('email')} maxLength={200} /></label>
            <label>Message<textarea rows={7} value={draft.body} onChange={event => update('body', event.target.value)} maxLength={10000} required placeholder="Write something for your community…" /></label>
            <label>Schedule for (your local time)<input type="datetime-local" value={draft.scheduledAt} onChange={event => update('scheduledAt', event.target.value)} /></label>
            <div className="composer-actions"><button type="button" className="message-secondary" disabled={busy || !data} onClick={() => save('draft')}>Save draft</button><button type="button" className="message-secondary" disabled={busy || !data || !draft.scheduledAt} onClick={() => save('schedule')}>Save schedule</button><button className="primary-button" disabled={busy || !data}>{busy ? 'Saving…' : 'Publish to member inboxes'}</button></div></fieldset>
          </form>
        </section>}
      </div>
    </div>
    <section className="message-history"><h2>Message history</h2><p>Latest 100 messages and 200 delivery records. External channels are never marked delivered without a verified provider callback.</p>
      {(data?.messages || []).map(item => <article key={item.id} className="message-history-row"><div><strong>{item.subject || 'Community message'}</strong><p>{item.body.slice(0, 160)}</p><small>{item.recipient_type} · {(item.channels || []).map(channelName).join(', ')} · {date(item.created_at)}</small></div><span className="access-badge">{item.status.replaceAll('_', ' ')}</span>{item.status === 'draft' && <button className="text-button" onClick={() => { setSelected(null); setDraft({ id: item.id, subject: item.subject, body: item.body, channels: item.channels, recipientType: item.recipient_type, recipientIds: item.recipient_ids, scheduledAt: '' }); }}>Edit draft</button>}</article>)}
      {data && !data.messages?.length && <p>No messages saved yet.</p>}
      {(data?.deliveries || []).map(item => <div className="delivery-row" key={item.id}><span>{item.member_name} · {channelName(item.channel)}</span><span>{item.status.replaceAll('_', ' ')}</span><time>{date(item.created_at)}</time></div>)}
    </section>
  </section>;
}
