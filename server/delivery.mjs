export function deliveryConfig(env) {
  return {
    email: Boolean(env.RESEND_API_KEY && env.RESEND_FROM),
    whatsapp: Boolean(env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_TEMPLATE_NAME && env.WHATSAPP_TEMPLATE_LANGUAGE && /^v\d+\.\d+$/.test(env.WHATSAPP_GRAPH_VERSION || "")),
    backend: Boolean(env.SUPABASE_SERVICE_ROLE_KEY && env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLISHABLE_KEY),
  };
}
export async function deliverJob(job, env, request = fetch) {
  const ready = deliveryConfig(env);
  if (!ready[job.channel]) return { status: "failed", error: "Provider is not configured" };
  const email = job.channel === "email";
  const url = email ? "https://api.resend.com/emails" : `https://graph.facebook.com/${env.WHATSAPP_GRAPH_VERSION}/${encodeURIComponent(env.WHATSAPP_PHONE_NUMBER_ID)}/messages`;
  const body = email ? { from: env.RESEND_FROM, to: [job.destination], subject: job.subject, text: `${job.community}\n\n${job.body}` } : {
    messaging_product: "whatsapp", to: job.destination.replace(/^\+/, ""), type: "template",
    template: { name: env.WHATSAPP_TEMPLATE_NAME, language: { code: env.WHATSAPP_TEMPLATE_LANGUAGE }, components: [{ type: "body", parameters: [job.community, job.subject || "Community update", job.body].map((text) => ({ type: "text", text: text.replace(/\s+/g, " ").trim() })) }] },
  };
  try {
    const response = await request(url, {
      method: "POST", signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${email ? env.RESEND_API_KEY : env.WHATSAPP_ACCESS_TOKEN}`, "Content-Type": "application/json", ...(email ? { "Idempotency-Key": `empleader/${job.id}` } : {}) },
      body: JSON.stringify(body),
    });
    if (!response.ok) return { status: response.status >= 500 ? "unknown" : "failed", error: `Provider returned HTTP ${response.status}. Check the provider dashboard.` };
    const result = await response.json();
    const id = email ? result.id : result.messages?.[0]?.id;
    return id ? { status: "accepted", provider: id } : { status: "unknown", error: "Provider returned no message ID. Reconcile before resending." };
  } catch {
    // Never store response bodies, tokens, destinations or arbitrary provider errors.
    return { status: "unknown", error: "Provider response was interrupted. Reconcile before resending." };
  }
}
