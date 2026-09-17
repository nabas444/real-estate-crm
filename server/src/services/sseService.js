import crypto from 'crypto';

/**
 * Server-Sent Events (SSE) Manager
 * Manages active SSE client connections grouped by userId and tenantId.
 */

// userId -> Set of client objects { id, res, tenantId, pingInterval }
const userClients = new Map();

/**
 * Register a new SSE connection for an authenticated user.
 */
export function registerClient(req, res) {
  const userId = req.user.id;
  const tenantId = req.tenantId || null;
  const clientId = crypto.randomUUID();

  // SSE response headers
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });

  if (res.flushHeaders) {
    res.flushHeaders();
  }

  // Periodic keepalive to prevent timeouts through proxies/browsers
  const pingInterval = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch (_) {
      clearInterval(pingInterval);
    }
  }, 20000);

  const client = {
    id: clientId,
    res,
    tenantId,
    pingInterval
  };

  if (!userClients.has(userId)) {
    userClients.set(userId, new Set());
  }
  userClients.get(userId).add(client);

  // Initial connection handshake
  res.write(`event: connected\ndata: ${JSON.stringify({
    status: 'connected',
    clientId,
    userId,
    timestamp: new Date().toISOString()
  })}\n\n`);

  // Cleanup on connection drop
  req.on('close', () => {
    clearInterval(pingInterval);
    const clients = userClients.get(userId);
    if (clients) {
      clients.delete(client);
      if (clients.size === 0) {
        userClients.delete(userId);
      }
    }
  });

  return clientId;
}

/**
 * Send real-time SSE event to a specific user across all their open tabs/devices.
 */
export function sendToUser(userId, event, data) {
  const clients = userClients.get(userId);
  if (!clients || clients.size === 0) return 0;

  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  let sentCount = 0;

  for (const client of Array.from(clients)) {
    try {
      client.res.write(payload);
      sentCount++;
    } catch (err) {
      clearInterval(client.pingInterval);
      clients.delete(client);
    }
  }

  if (clients.size === 0) {
    userClients.delete(userId);
  }

  return sentCount;
}

/**
 * Broadcast real-time SSE event to all users within an organization/tenant.
 */
export function sendToTenant(tenantId, event, data) {
  if (!tenantId) return 0;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  let sentCount = 0;

  for (const [userId, clients] of userClients.entries()) {
    for (const client of Array.from(clients)) {
      if (client.tenantId === tenantId) {
        try {
          client.res.write(payload);
          sentCount++;
        } catch (err) {
          clearInterval(client.pingInterval);
          clients.delete(client);
        }
      }
    }
    if (clients.size === 0) {
      userClients.delete(userId);
    }
  }

  return sentCount;
}

/**
 * Broadcast real-time SSE event to all connected users.
 */
export function broadcastAll(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  let sentCount = 0;

  for (const [userId, clients] of userClients.entries()) {
    for (const client of Array.from(clients)) {
      try {
        client.res.write(payload);
        sentCount++;
      } catch (err) {
        clearInterval(client.pingInterval);
        clients.delete(client);
      }
    }
    if (clients.size === 0) {
      userClients.delete(userId);
    }
  }

  return sentCount;
}

/**
 * Total active connections metrics
 */
export function getMetrics() {
  let totalConnections = 0;
  for (const clients of userClients.values()) {
    totalConnections += clients.size;
  }
  return {
    connectedUsers: userClients.size,
    totalConnections
  };
}

/**
 * Get total count of active SSE client connections.
 */
export function getClientCount() {
  return getMetrics().totalConnections;
}

export default {
  registerClient,
  sendToUser,
  sendToTenant,
  broadcastAll,
  getClientCount,
  getMetrics
};
