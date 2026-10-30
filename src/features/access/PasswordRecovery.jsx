import { useState } from 'react';
import { supabase } from '../../supabase';
import { saveRecoveredPassword } from './recoveryActions.mjs';

export default function PasswordRecovery({ onComplete, onSignOut }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      await saveRecoveredPassword(supabase.auth, password, confirmation);
      onComplete();
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  return <div className="auth-page"><div className="auth-card"><h1>Choose a new password</h1><form onSubmit={submit}>
    <label htmlFor="new-password">New password</label><input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={event => setPassword(event.target.value)} />
    <label htmlFor="confirm-password">Confirm password</label><input id="confirm-password" type="password" autoComplete="new-password" minLength={8} required value={confirmation} onChange={event => setConfirmation(event.target.value)} />
    {error && <p role="alert">{error}</p>}<button disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
    </form><button className="text-button" disabled={busy} onClick={async () => { const error = await onSignOut(); if (error) setError(error.message); }}>Cancel and sign out</button></div></div>;
}
