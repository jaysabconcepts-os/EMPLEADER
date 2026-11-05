import test from "node:test";
import assert from "node:assert/strict";
import { deliveryConfig, deliverJob } from "../server/delivery.mjs";
import handler from "../api/delivery.mjs";
const env = { RESEND_API_KEY: "fake-email-key", RESEND_FROM: "Community <test@example.test>", WHATSAPP_ACCESS_TOKEN: "fake-wa-key", WHATSAPP_PHONE_NUMBER_ID: "123", WHATSAPP_TEMPLATE_NAME: "community_update", WHATSAPP_TEMPLATE_LANGUAGE: "en", WHATSAPP_GRAPH_VERSION: "v23.0" };
const job = { id: "synthetic-job", channel: "email", destination: "member@example.test", subject: "Update", body: "Hello <member>", community: "Test community" };
test("missing provider configuration never attempts an external request", async () => {
  assert.deepEqual(deliveryConfig({}), { email: false, whatsapp: false, backend: false });
  assert.equal((await deliverJob(job, {}, () => { throw new Error("Must not send"); })).status, "failed");
});
test("Resend uses one recipient, plain text and a stable idempotency key; acceptance is not delivery", async () => {
  const result = await deliverJob(job, env, async (url, options) => {
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(options.headers["Idempotency-Key"], "empleader/synthetic-job");
    const body = JSON.parse(options.body);
    assert.deepEqual(body.to, [job.destination]);
    assert.ok(!body.html);
    return { ok: true, json: async () => ({ id: "provider-email-id" }) };
  });
  assert.deepEqual(result, { status: "accepted", provider: "provider-email-id" });
});
test("WhatsApp uses the configured approved template with three text parameters", async () => {
  const result = await deliverJob({ ...job, channel: "whatsapp", destination: "+233200000000" }, env, async (url, options) => {
    assert.equal(url, "https://graph.facebook.com/v23.0/123/messages");
    const body = JSON.parse(options.body);
    assert.equal(body.type, "template");
    assert.equal(body.to, "233200000000");
    assert.equal(body.template.name, "community_update");
    assert.deepEqual(body.template.components[0].parameters.map((p) => p.text), [job.community, job.subject, job.body]);
    return { ok: true, json: async () => ({ messages: [{ id: "provider-wa-id" }] }) };
  });
  assert.equal(result.status, "accepted");
});
test("provider rejection is failed; interrupted or ambiguous attempts are never automatically retried", async () => {
  assert.equal((await deliverJob(job, env, async () => ({ ok: false, status: 400 }))).status, "failed");
  assert.equal((await deliverJob(job, env, async () => ({ ok: false, status: 503 }))).status, "unknown");
  const result = await deliverJob(job, env, async () => { throw new Error("fake-secret-value"); });
  assert.equal(result.status, "unknown");
  assert.ok(!JSON.stringify(result).includes("fake-secret-value"));
});
test("delivery endpoint rejects unauthenticated callers before any provider or database request", async () => {
  let status, body;
  const res = { setHeader() {}, status(value) { status = value; return this; }, json(value) { body = value; } };
  await handler({ method: "POST", headers: {}, body: { community: "not-authorized" } }, res);
  assert.equal(status, 401);
  assert.match(body.error, /Sign in/);
});

test("a valid login without community authority never creates a privileged client", async () => {
  const { createDeliveryHandler } = await import("../api/delivery.mjs");
  let clients = 0, status;
  const endpoint = createDeliveryHandler({ env: { VITE_SUPABASE_URL: "https://example.test", VITE_SUPABASE_PUBLISHABLE_KEY: "test", SUPABASE_SERVICE_ROLE_KEY: "server-secret" }, clientFactory: () => {
    clients++;
    return { auth: { getUser: async () => ({ data: { user: { id: "member" } } }) }, rpc: async () => ({ error: { message: "Not authorized" } }) };
  } });
  await endpoint({ method: "POST", headers: { authorization: "Bearer fake-session" }, body: { community: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" } }, { setHeader() {}, status(value) { status = value; return this; }, json() {} });
  assert.equal(status, 403);
  assert.equal(clients, 1);
});

test("authorized dispatch uses only claimed database destinations and records provider outcomes", async () => {
  const { createDeliveryHandler } = await import("../api/delivery.mjs");
  const calls = [], results = [];
  const endpoint = createDeliveryHandler({ env: { ...env, VITE_SUPABASE_URL: "https://example.test", VITE_SUPABASE_PUBLISHABLE_KEY: "test", SUPABASE_SERVICE_ROLE_KEY: "server-secret" }, wait: async () => {}, deliver: async (item) => {
    assert.equal(item.destination, "database-recipient@example.test");
    return { status: "accepted", provider: "synthetic-id" };
  }, clientFactory: (url, key) => ({
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
    rpc: async (name, args) => {
      calls.push([key === "server-secret" ? "service" : "caller", name, args]);
      if (name === "em_claim_external_jobs") return { data: [{ ...job, destination: "database-recipient@example.test" }] };
      if (name === "em_finish_external_job") { results.push(args); return {}; }
      return { data: { pending: 0, jobs: [] } };
    },
  }) });
  let status, response;
  await endpoint({ method: "POST", headers: { authorization: "Bearer fake-session" }, body: { community: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", destination: "ignored-attacker@example.test" } }, { setHeader() {}, status(value) { status = value; return this; }, json(value) { response = value; } });
  assert.equal(status, 200);
  assert.equal(response.processed, 1);
  assert.equal(calls[0][0], "caller");
  assert.equal(calls[0][1], "em_external_history");
  assert.equal(results[0].p_status, "accepted");
});
