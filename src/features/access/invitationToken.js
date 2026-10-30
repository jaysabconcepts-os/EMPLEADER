export function readInvitationToken() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('invite') || new URLSearchParams(window.location.search).get('invite');
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
}
