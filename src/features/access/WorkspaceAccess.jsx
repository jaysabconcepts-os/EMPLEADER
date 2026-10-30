import { useEffect, useState } from 'react';
import { supabase } from '../../supabase';
import { readAll } from '../../data/readAll.mjs';
import { capabilities } from './capabilities.mjs';
import { AccessContext } from './accessContext';

export default function WorkspaceAccess({ user, workspace, children, onBack }) {
  const [state, setState] = useState({ access: null, error: '' });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [admin, assignments] = await Promise.all([
          supabase.rpc('em_is_workspace_admin', { p_workspace_id: workspace.id }),
          readAll(supabase.from('community_access').select('id,workspace_id,community_id,user_id,role')
            .eq('workspace_id', workspace.id).eq('user_id', user.id)),
        ]);
        if (admin.error || assignments.error) throw admin.error || assignments.error;
        const access = capabilities({ userId: user.id, workspace, admin: admin.data, assignments: assignments.data });
        if (access.role === 'Member') throw new Error('You no longer have leadership access to this workspace.');
        if (active) setState({ access, error: '' });
      } catch (error) {
        if (active) setState({ access: null, error: error.message || 'Unable to verify workspace access.' });
      }
    }
    load();
    const refresh = () => setRevision(value => value + 1);
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => { active = false; window.removeEventListener('focus', refresh); window.clearInterval(timer); };
  }, [user.id, workspace, revision]);
  if (state.error) return <div className="auth-page"><div className="auth-card"><h2>Unable to verify access</h2><p role="alert">{state.error}</p><button onClick={() => setRevision(value => value + 1)}>Retry</button><button onClick={onBack}>Choose workspace</button></div></div>;
  if (!state.access) return <p role="status">Checking workspace permissions…</p>;
  return <AccessContext.Provider value={state.access}>{children}</AccessContext.Provider>;
}
