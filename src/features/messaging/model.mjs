export const CHANNELS = ['in_app', 'email', 'sms', 'whatsapp'];
export const TEMPLATES = [
  { name: 'Community update', subject: 'An update from your community', body: 'Hello,\n\nHere is the latest update from our community:\n\n' },
  { name: 'Meeting reminder', subject: 'Upcoming community meeting', body: 'Hello,\n\nA reminder about our upcoming meeting.\nDate:\nTime:\nLocation:\n\nWe look forward to seeing you.' },
  { name: 'Welcome', subject: 'Welcome to our community', body: 'Welcome!\n\nWe are glad you are part of our community. Please reply if you have any questions.' },
];

export function validateMessage(message, action) {
  if (!message.body.trim()) return 'Enter a message.';
  if (message.body.length > 10000) return 'Messages must be 10,000 characters or fewer.';
  if (!message.channels.length || message.channels.some(channel => !CHANNELS.includes(channel))) return 'Select a supported channel.';
  if (message.recipientType !== 'workspace' && !message.recipientIds.length) return 'Select at least one recipient.';
  if (message.recipientType === 'individual' && message.recipientIds.length !== 1) return 'Select one individual.';
  if (message.channels.includes('email') && !message.subject.trim()) return 'Email requires a subject.';
  if (action === 'schedule' && (!message.scheduledAt || !Number.isFinite(new Date(message.scheduledAt).getTime()) || new Date(message.scheduledAt).getTime() <= Date.now())) return 'Choose a future date and time.';
  return '';
}

export function initialMessage() {
  return { id: null, subject: '', body: '', channels: ['in_app'], recipientType: 'community', recipientIds: [], scheduledAt: '' };
}

export function featureError(error) {
  if (['PGRST202', 'PGRST205', '42P01', '42883'].includes(error?.code)) return 'This feature is unavailable. Refresh and try again, or ask your community administrator to verify the deployed API configuration.';
  if (error?.code === '23514') return 'Check the required fields, dates, lengths and selected options.';
  if (error?.code === '23503') return 'A selected record is no longer available. Refresh and choose again.';
  if (error?.code === 'P0002') return 'This item is unavailable in the selected community.';
  return error?.message || 'The request could not be completed. Please try again.';
}
