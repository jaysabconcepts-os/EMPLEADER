import { useEffect, useState } from 'react';
import { supabase } from '../../supabase';
import Invitation from './Invitation';
import MemberPortal from './MemberPortal';
import { readAll } from '../../data/readAll.mjs';

export default function SessionGate({ user, invitationToken, clearInvitation, onSignOut, children }) {
  const [identity, setIdentity] = useState(null);
  const [error, setError] = useState('');
  const [dismissed, setDismissed] = useState(false);
  const [leaderView, setLeaderView] = useState(false);
  const [revision, setRevision] = useState(0);
  const [hasLeadership, setHasLeadership] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.rpc('em_has_member_identity'),
      readAll(supabase.from('workspaces').select('id')),
    ]).then(([{ data, error: err }, workspaces]) => {
      if (!active) return;
      if (err || workspaces.error) setError((err || workspaces.error).message);
      else { setIdentity(Boolean(data)); setHasLeadership(workspaces.data.length > 0); setError(''); }
    }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [user.id, revision]);
  if (invitationToken && !dismissed) return <Invitation token={invitationToken} user={user} onSignOut={onSignOut} onAccepted={() => { setDismissed(true); clearInvitation(); setRevision(value => value + 1); }} />;
  if (error) return <div className="auth-page"><div className="auth-card"><h2>Unable to check community access</h2><p role="alert">{error}</p><button className="primary-button" onClick={() => setRevision(value => value + 1)}>Retry</button><button className="text-button" onClick={onSignOut}>Sign out</button></div></div>;
  if (identity === null) return <div className="auth-page" role="status">Checking your access…</div>;
  if (identity && (!leaderView || !hasLeadership)) return <MemberPortal user={user} onSignOut={onSignOut} onLeaderWorkspace={hasLeadership ? () => setLeaderView(true) : null} />;
  return <>{identity && <div className="invitation-banner"><button className="text-button" onClick={() => setLeaderView(false)}>Return to member inbox</button></div>}{children}</>;
}
