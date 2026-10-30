import { useEffect, useState } from 'react';
import { call } from '../messaging/api';
import ConversationThread from '../messaging/ConversationThread';

export default function MemberPortal({ user, onSignOut, onLeaderWorkspace }) {
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState('');
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [threadRevision, setThreadRevision] = useState(0);
  useEffect(() => {
    let active = true;
    const load = () => call('em_member_portal').then(result => { if (active) { setData(result); setThreadRevision(value => value + 1); setSelected(id => result.conversations.some(c => c.id === id) ? id : ''); setError(''); } }).catch(err => { if (active) { setData(null); setSelected(''); setError(err.message); } });
    load();
    const timer = window.setInterval(load, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [revision]);
  async function send(event) {
    event.preventDefault(); if (busy || !selected || !reply.trim()) return; setBusy(true); setError('');
    try { await call('em_reply', { p_conversation: selected, p_body: reply }); setReply(''); setRevision(value => value + 1); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  const conversation = data?.conversations?.find(item => item.id === selected);
  return <div className="member-portal"><header><strong>EMPLEADER</strong><span>{user.email}</span><button className="text-button" onClick={() => setRevision(value => value + 1)}>Refresh</button>{onLeaderWorkspace && <button className="text-button" onClick={onLeaderWorkspace}>Leader workspaces</button>}<button className="text-button" onClick={async () => { const error = await onSignOut(); if (error) setError(error.message); }}>Sign out</button></header><main><div className="eyebrow">YOUR COMMUNITY SPACE</div><h1>Welcome to your communities.</h1><p>Your leader controls the information and conversations available here.</p>
    {error && <p role="alert" className="message-error">{error}</p>}{!data && !error && <p role="status">Loading your community access…</p>}
    {data && !data.communities.length && <div className="directory-panel">No active community access. Ask your leader for an invitation.</div>}
    <div className="portal-communities">{data?.communities.map(item => <article className="directory-panel" key={item.id}><h2>{item.name}</h2><p>{item.description}</p><small>{item.can_reply ? 'Replies permitted' : 'Replies disabled by your leader'}</small></article>)}</div>
    <div className="messaging-layout"><aside className="conversation-panel"><h2>Your inbox</h2>{data?.conversations.map(item => <button className={`conversation-item ${selected === item.id ? 'selected' : ''}`} key={item.id} onClick={async () => { setSelected(item.id); setReply(''); try { await call('em_mark_conversation_read', { p_conversation: item.id }); setRevision(value => value + 1); } catch (err) { setError(err.message); } }}><span><strong>{item.community_name}</strong><small>{item.preview || 'Community conversation'}</small></span>{item.unread > 0 && <span className="unread-count">{item.unread}</span>}</button>)}</aside>
    <section className="message-composer">{conversation ? <><h2>{conversation.community_name}</h2><ConversationThread key={conversation.id} conversationId={conversation.id} revision={threadRevision} />{conversation.can_reply ? <form onSubmit={send}><label htmlFor="member-reply">Reply<textarea id="member-reply" value={reply} onChange={event => setReply(event.target.value)} maxLength={10000} required /></label><button className="primary-button" disabled={busy || !reply.trim()}>Send reply</button></form> : <p>Replies are disabled for this community.</p>}</> : <p>Select a conversation to view messages.</p>}</section></div>
    {data?.activities?.length > 0 && <section className="directory-panel"><h2>Permitted activities</h2>{data.activities.map(item => <p key={item.id}>{item.action.replaceAll('_', ' ')} · {new Date(item.created_at).toLocaleString()}</p>)}</section>}
    </main></div>;
}
