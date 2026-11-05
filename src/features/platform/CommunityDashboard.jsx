import { useEffect, useState } from "react";
import { call } from "../messaging/api";
import { isManager } from "./model.mjs";
import { useReload } from "./hooks";
import CommunityDashboardView from "./CommunityDashboardView";
export default function CommunityDashboard({
  profile,
  communities,
  selected,
  onOpen,
  onProfileSaved,
  onBrowseCommunities,
}) {
  const [data, setData] = useState(null),
    [error, setError] = useState("");
  const [revision, reload] = useReload();
  useEffect(() => {
    let active = true;
    const targets = selected ? [selected] : communities;
    async function load() {
      const results = await Promise.all(
        targets.map(async (c) => {
          const [summary, activities, inbox, channels] = await Promise.allSettled([
            isManager(c.role)
              ? call("em_community_summary", { p_community: c.id })
              : Promise.resolve(null),
            call("em_activities", { p_community: c.id }),
            call("em_community_inbox", { p_community: c.id }),
            call("em_shared_channels", { p_community: c.id }),
          ]);
          return {
            community: c,
            summary: summary.status === "fulfilled" ? summary.value : null,
            activities:
              activities.status === "fulfilled" ? activities.value : null,
            inbox: inbox.status === "fulfilled" ? inbox.value : null,
            channels: channels.status === "fulfilled" ? channels.value : null,
            failed:
              summary.status === "rejected" ||
              activities.status === "rejected" ||
              inbox.status === "rejected" || channels.status === "rejected",
          };
        }),
      );
      if (active) {
        setData(results);
        setError(
          results.some((r) => r.failed)
            ? "Some sections are unavailable for your permissions or could not refresh. Totals below use only available data."
            : "",
        );
      }
    }
    load().catch((error) => {
      if (active) {
        setData(null);
        setError(error.message);
      }
    });
    return () => {
      active = false;
    };
  }, [communities, selected, revision]);
  return <CommunityDashboardView profile={profile} communities={communities} selected={selected} onOpen={onOpen} onProfileSaved={onProfileSaved} onBrowseCommunities={onBrowseCommunities} data={data} error={error} onReload={reload} />;
}
