import { useEffect, useState, useCallback } from "react";
import { call } from "../messaging/api";
import { loadMemberHome } from "./memberHome.mjs";
export function useMemberHome(communities) {
  const [state, setState] = useState(null);
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((v) => v + 1), []);
  useEffect(() => {
    let active = true;
    loadMemberHome(communities, call).then((data) => {
      if (active) setState({ communities, data });
    });
    const timer = setInterval(reload, 60000);
    window.addEventListener("empleader-messages-changed", reload);
    return () => { active = false; clearInterval(timer); window.removeEventListener("empleader-messages-changed", reload); };
  }, [communities, revision, reload]);
  // Never display a previous community's updates during a scope change.
  return { data: state?.communities === communities ? state.data : null, reload };
}
