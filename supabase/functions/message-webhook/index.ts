import { getProvider, unavailable, type Channel } from '../_shared/providers.ts';

// Scaffolding only. Do not deploy until a verified provider adapter and durable event handler exist.
Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const channel = new URL(request.url).searchParams.get('channel') as Channel;
  const provider = getProvider(channel);
  if (!provider) return unavailable();
  try {
    await provider.verifyWebhook(request);
    // No 2xx acknowledgement until a verified event is durably recorded and applied idempotently.
    return Response.json({ error: 'Webhook persistence has not been configured.' }, { status: 503 });
  } catch {
    return Response.json({ error: 'Invalid webhook authentication.' }, { status: 401 });
  }
});
