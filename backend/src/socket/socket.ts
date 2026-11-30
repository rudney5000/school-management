import { Server as HttpServer } from 'http';
import { Server as SocketServer } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { allowedOrigins } from '@/config/cors';
import { env } from '@/config/env';
import { registerChatHandlers } from './handlers/chat.handler';
import { socketAuthMiddleware } from './middleware/socket-auth';
import { logRedisErrors, redisClient } from '@/lib/redis';

let io: SocketServer;

export function initSocketServer(httpServer: HttpServer): SocketServer {
  io = new SocketServer(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
  });

  // With Redis, the adapter relays events between API instances. Without it
  // (a school's local server), Socket.IO keeps its in-memory adapter, which is
  // enough for a single process.
  const pubClient = redisClient;
  if (pubClient) {
    // duplicate() copies the options but not the listeners: without its own
    // error handler, this client's errors are unhandled.
    const subClient = pubClient.duplicate();
    logRedisErrors(subClient, 'subscriber');
    io.adapter(createAdapter(pubClient, subClient));
  }

  io.use(socketAuthMiddleware);

  io.on('connection', (socket) => {
    console.log(`✓ Socket connected: ${socket.id} (user: ${socket.data.userId})`);

    // Presence is best effort: a Redis outage must not break the connection.
    pubClient?.set(`online:${socket.data.userId}`, '1', 'EX', 300).catch(() => {});

    socket.broadcast.emit('user:online', { userId: socket.data.userId });

    socket.join(`user:${socket.data.userId}`);

    if (['admin', 'super_admin', 'director'].includes(socket.data.role)) {
      socket.join(`reports:admins:${socket.data.subSchoolId}`);
    }

    // The chat is cloud-only (ADR-011): a school's server keeps the socket for
    // the rest, but takes no message.
    if (env.DEPLOYMENT_MODE === 'cloud') registerChatHandlers(io, socket, pubClient);

    socket.on('disconnect', () => {
      pubClient?.del(`online:${socket.data.userId}`).catch(() => {});
      socket.broadcast.emit('user:offline', { userId: socket.data.userId });
      console.log(`✗ Socket disconnected: ${socket.id}`);
    });
  });

  return io;
}

export function getIo(): SocketServer {
  if (!io) throw new Error('Socket.io not initialized');
  return io;
}
