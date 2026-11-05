import { supabase } from '../../supabase';
import { featureError } from './model.mjs';

export async function call(name, args = {}) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw Object.assign(new Error(featureError(error)), { code: error.code });
  return data;
}

export async function loadMembers(workspaceId) {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.from('members').select('id, community_id, full_name, email, phone')
      .eq('workspace_id', workspaceId).order('id').range(offset, offset + 999);
    if (error) throw Object.assign(new Error(featureError(error)), { code: error.code });
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}
