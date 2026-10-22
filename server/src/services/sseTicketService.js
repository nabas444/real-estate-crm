import crypto from 'crypto';

// In-memory store: ticket -> { userId, tenantId, user, expiresAt }
const ticketStore = new Map();

// Periodic sweep for expired tickets every 60 seconds
setInterval(() => {
  const now = Date.now();
  for (const [ticket, data] of ticketStore.entries()) {
    if (data.expiresAt <= now) {
      ticketStore.delete(ticket);
    }
  }
}, 60000).unref();

/**
 * Creates a single-use stream ticket valid for 60 seconds
 */
export function createStreamTicket(user, tenantId) {
  const ticket = crypto.randomBytes(32).toString('hex');
  const expiresAt = Date.now() + 60 * 1000;
  ticketStore.set(ticket, {
    user,
    tenantId,
    expiresAt
  });
  return { ticket, expiresIn: 60 };
}

/**
 * Consumes a ticket once. Returns session payload if valid, null otherwise.
 */
export function consumeStreamTicket(ticket) {
  if (!ticket || typeof ticket !== 'string') return null;
  const data = ticketStore.get(ticket);
  if (!data) return null;

  // Single-use: delete immediately to prevent reuse
  ticketStore.delete(ticket);

  if (data.expiresAt < Date.now()) {
    return null; // Expired
  }

  return data;
}

export default {
  createStreamTicket,
  consumeStreamTicket
};
