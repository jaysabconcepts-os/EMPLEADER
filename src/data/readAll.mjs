// Keep the Supabase { data, error } contract so callers cannot mistake a failed
// later page for a complete directory. An ID tie-breaker makes paging stable.
export async function readAll(query, pageSize = 1000) {
  const rows = [];
  query = query.order('id');
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await query.range(offset, offset + pageSize - 1);
    if (error) return { data: null, error };
    rows.push(...(data || []));
    if (!data || data.length < pageSize) return { data: rows, error: null };
  }
}
