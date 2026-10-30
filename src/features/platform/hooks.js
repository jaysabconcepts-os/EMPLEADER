import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../supabase";
import { readAll } from "../../data/readAll.mjs";
export function useAudience(communityId, enabled = true) {
  const [state, setState] = useState({ members: [], groups: [], error: "" });
  useEffect(() => {
    let active = true;
    if (!enabled) return;
    Promise.all([
      readAll(
        supabase
          .from("members")
          .select("id,full_name")
          .eq("community_id", communityId)
          .is("archived_at", null),
      ),
      readAll(
        supabase
          .from("groups")
          .select("id,name")
          .eq("community_id", communityId)
          .is("archived_at", null),
      ),
    ])
      .then(([members, groups]) => {
        if (active)
          setState({
            members: members.data || [],
            groups: groups.data || [],
            error: (members.error || groups.error)?.message || "",
          });
      })
      .catch((error) => {
        if (active) setState({ members: [], groups: [], error: error.message });
      });
    return () => {
      active = false;
    };
  }, [communityId, enabled]);
  return state;
}
export function useReload() {
  const [revision, setRevision] = useState(0);
  return [revision, useCallback(() => setRevision((v) => v + 1), [])];
}
