export default function EngagementMethodology() {
  return (
    <details className="platform-card">
      <summary>How classifications work</summary>
      <p>
        Each authored post, comment, member message reply, non-anonymous poll vote or RSVP counts
        once. Very active: at least 10 records on 4 days. Active: at least 3
        records on 2 days. Less active: any other recorded participation.
        Inactive: no records with tracking covering the full period. Insufficient data:
        insufficient coverage or no supported account link. These descriptive
        thresholds are not a measure of personal commitment.
      </p>
      <p>
        No financial data, automated messages or system alerts are counted.
        Anonymous votes appear only in community totals. Event attendance and
        unsupported interactions are not inferred. Days follow the community timezone;
        custom range boundaries use UTC. Group filters select members, while
        activity totals remain scoped to their community.
      </p>
    </details>
  );
}
