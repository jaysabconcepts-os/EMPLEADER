import { setTimeout as pause } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { deliveryConfig, deliverJob } from "../server/delivery.mjs";
export const config = { maxDuration: 60 };
export function createDeliveryHandler({ env = process.env, clientFactory = createClient, deliver = deliverJob, wait = pause } = {}) {
 return async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!["GET", "POST"].includes(req.method)) return res.status(405).json({ error: "Method not allowed" });
  const configured = deliveryConfig(env);
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return res.status(401).json({ error: "Sign in required" });
  if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_PUBLISHABLE_KEY) return res.status(503).json({ error: "Backend configuration is unavailable" });
  const client = clientFactory(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const { data: identity, error: authError } = await client.auth.getUser(token);
    if (authError || !identity.user) return res.status(401).json({ error: "Session expired. Sign in again" });
    const community = req.method === "GET" ? req.query.community : req.body?.community;
    if (typeof community !== "string" || !/^[a-f0-9-]{36}$/i.test(community)) return res.status(400).json({ error: "Choose a community" });
    // Run with the caller's JWT before creating any privileged connection.
    const { data: history, error: denied } = await client.rpc("em_external_history", { p_community: community });
    if (denied) return res.status(403).json({ error: "Delivery history is unavailable for this account or the delivery migration is missing" });
    const channels = ["email"].filter((ch) => configured[ch] && configured.backend);
    if (req.method === "GET") return res.status(200).json({ channels, ...history });
    if (!channels.length) return res.status(503).json({ error: "Email sending needs server-side setup" });
    const service = clientFactory(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: jobs, error: claimError } = await service.rpc("em_claim_external_jobs", { p_community: community, p_channels: channels });
    if (claimError) return res.status(503).json({ error: "The delivery queue could not be claimed" });
    for (const job of jobs) {
      const result = await deliver(job, env);
      const { error } = await service.rpc("em_finish_external_job", { p_job: job.id, p_status: result.status, p_provider: result.provider || null, p_error: result.error || null });
      if (error) return res.status(503).json({ error: "A provider attempt could not be recorded. Reconcile delivery history before resending" });
      await wait(600);
    }
    const { data, error } = await client.rpc("em_external_history", { p_community: community });
    if (error) return res.status(503).json({ error: "Refresh delivery history to check results" });
    return res.status(200).json({ processed: jobs.length, channels, ...data });
  } catch {
    return res.status(503).json({ error: "Delivery service is temporarily unavailable" });
  }
}
}
export default createDeliveryHandler();
