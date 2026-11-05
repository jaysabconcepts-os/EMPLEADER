import { useEffect, useRef, useState } from 'react';
import ProfileAvatar from "../platform/ProfileAvatar";
import { call } from './api';
import { mergeThread } from './thread.mjs';

export default function ConversationThread({ conversationId, revision, communityName = "Community" }) {
  const [page, setPage] = useState({ items: [], cursor: null, has_more: false });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const generation = useRef(0);
  useEffect(() => {
    let active = true;
    generation.current += 1;
    call('em_conversation_thread', { p_conversation: conversationId }).then(data => {
      if (active) { setPage(previous => mergeThread(previous, data)); setError(''); }
    }).catch(err => { if (active) { setPage({ items: [], cursor: null, has_more: false }); setError(err.message); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; generation.current += 1; };
  }, [conversationId, revision]);
  async function older() {
    if (busy || !page.cursor) return;
    const requestGeneration = generation.current;
    setBusy(true);
    try {
      const data = await call('em_conversation_thread', { p_conversation: conversationId, p_before_time: page.cursor.created_at, p_before_id: page.cursor.id });
      if (generation.current !== requestGeneration) return;
      setPage(previous => mergeThread(data, previous, false));
      setError('');
    } catch (err) { if (generation.current === requestGeneration) setError(err.message); }
    finally { setBusy(false); }
  }
  return <div className="conversation-thread" aria-live="polite">
    {error && <p role="alert" className="message-error">{error}</p>}
    {page.has_more && <button className="text-button" disabled={busy} onClick={older}>{busy ? 'Loading…' : 'Load earlier messages'}</button>}
    {page.items.map(item => <article className={`message-bubble ${item.is_leader ? 'from-leader' : ''}`} key={item.id}><span className="chat-sender"><ProfileAvatar name={item.sender_name || (item.is_leader ? communityName : 'Member')} image={item.sender_image} /><strong>{item.sender_name || (item.is_leader ? communityName : 'Member')}</strong></span>{item.subject && <h3>{item.subject}</h3>}<p>{item.body}</p><time>{new Date(item.created_at).toLocaleString()}</time></article>)}
    {!page.items.length && !error && <p role="status">{loading ? 'Loading messages…' : 'No inbox messages yet.'}</p>}
  </div>;
}
