import { createContext, useContext } from 'react';

export const AccessContext = createContext(null);
export function useAccess() {
  const access = useContext(AccessContext);
  if (!access) throw new Error('Workspace access has not been loaded.');
  return access;
}
