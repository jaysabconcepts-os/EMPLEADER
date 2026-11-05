import { useCallback, useEffect, useState } from "react";
import { call } from "../messaging/api";
export function useActivityHub(communityId) {
  const [state, setState] = useState({ data: null, error: "", loading: true });
  const load = useCallback(async () => {
    try {
      const data = await call("em_activity_hub", { p_community: communityId });
      setState({ data, error: "", loading: false });
    } catch (e) {
      setState({ data: null, error: e.message, loading: false });
    }
  }, [communityId]);
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const data = await call("em_activity_hub", {
          p_community: communityId,
        });
        if (active) setState({ data, error: "", loading: false });
      } catch (e) {
        if (active) setState({ data: null, error: e.message, loading: false });
      }
    }
    refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener("empleader-notifications-changed", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("empleader-notifications-changed", refresh);
    };
  }, [communityId]);
  return { ...state, reload: load };
}
