const palette = ["#754bf5", "#17bd82", "#a794ee", "#7ed6b5", "#b87be9", "#8482c4"];
export function communitySegments(summaries) {
  const rows = summaries.filter((row) => Number(row.summary?.members) > 0).map((row) => ({ community: row.community, count: Number(row.summary.members) }));
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  let offset = 0;
  return { total, segments: rows.map((row, index) => {
    const fraction = row.count / total * 100;
    const segment = { ...row, fraction, offset, color: palette[index % palette.length] };
    offset += fraction;
    return segment;
  }) };
}
