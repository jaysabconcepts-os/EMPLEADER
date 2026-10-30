/** Server-only contract. No provider or paid service is activated by this module. */
export type Channel = 'email' | 'sms' | 'whatsapp';
export type Outbound = {
  deliveryId: string;
  destination: string;
  subject: string;
  body: string;
  idempotencyKey: string;
};
export type VerifiedEvent =
  | { type: 'delivery'; eventId: string; providerMessageId: string; status: 'delivered' | 'failed' }
  | { type: 'inbound'; eventId: string; sender: string; receiver: string; body: string; providerThreadId?: string; optOut: boolean };
export interface Provider {
  channel: Channel;
  /** Must use the vendor's idempotency support or a durable server-side outbox. */
  send(message: Outbound): Promise<{ providerMessageId: string }>;
  /** Verify vendor signature and timestamp against the raw body before returning an event. */
  verifyWebhook(request: Request): Promise<VerifiedEvent>;
}

// Deliberately empty until provider choice, credentials, sender registration and costs are approved.
const providers = new Map<Channel, Provider>();
export function getProvider(channel: Channel): Provider | undefined { return providers.get(channel); }
export function unavailable(): Response {
  return Response.json({ error: 'External messaging provider is not configured. No delivery was attempted.' }, { status: 503 });
}
export function retryDelay(attempt: number, random = Math.random()): number {
  // Bound retries to five attempts in the eventual worker; retry transient failures only.
  return Math.min(3600000, 30000 * 2 ** Math.max(0, Math.min(attempt, 7))) + Math.floor(random * 10000);
}
