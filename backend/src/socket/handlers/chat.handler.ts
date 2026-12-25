import { Server, Socket } from 'socket.io';
import type { Redis } from 'ioredis';
import { ChatService } from '@/modules/chat/chat.service';
import type {
  SendMessageInput,
  EditMessageInput,
  AddReactionInput,
  UploadedFile,
} from '@/modules/chat/chat.schema';

const chatService = new ChatService();

export function registerChatHandlers(io: Server, socket: Socket, redis: Redis | null) {
  const userId = socket.data.userId;
  const userRole = socket.data.role;

  socket.on('join_conversation', async (conversationId: string) => {
    try {
      await chatService['assertMember'](conversationId, userId);
      socket.join(conversationId);
      socket.emit('joined_conversation', { conversationId });
    } catch {
      socket.emit('error', { message: 'Accès refusé' });
    }
  });

  socket.on('leave_conversation', (conversationId: string) => {
    socket.leave(conversationId);
  });

  socket.on(
    'message:send',
    async (data: {
      conversationId: string;
      input: SendMessageInput & { attachments?: UploadedFile[] };
    }) => {
      try {
        const message = await chatService.sendMessage(
          data.conversationId,
          userId,
          userRole,
          data.input,
        );

        if (data.input.attachments?.length) {
          try {
            await chatService.saveAttachments(message.id, userId, data.input.attachments);
          } catch (attachErr) {
            console.error('✗ Erreur sauvegarde attachments:', attachErr);
            socket.emit('error', { message: 'Message envoyé mais fichier non attaché' });
          }
        }

        const messageWithAttachments = await chatService.findMessageById(message.id);
        io.to(data.conversationId).emit('message:new', messageWithAttachments);
      } catch (err) {
        console.error('✗ Erreur message:send:', err);
        socket.emit('error', { message: 'Erreur envoi message' });
      }
    },
  );

  socket.on(
    'message:edit',
    async (data: { conversationId: string; messageId: string; input: EditMessageInput }) => {
      try {
        const message = await chatService.editMessage(data.messageId, userId, data.input);
        io.to(data.conversationId).emit('message:edited', message);
      } catch {
        socket.emit('error', { message: 'Erreur modification message' });
      }
    },
  );

  socket.on('message:delete', async (data: { conversationId: string; messageId: string }) => {
    try {
      const message = await chatService.deleteMessage(data.messageId, userId);
      io.to(data.conversationId).emit('message:deleted', {
        messageId: data.messageId,
        conversationId: data.conversationId,
      });
    } catch {
      socket.emit('error', { message: 'Erreur suppression message' });
    }
  });

  socket.on('message:read', async (data: { conversationId: string; messageId: string }) => {
    try {
      await chatService.markAsRead(data.conversationId, userId, data.messageId);
      io.to(data.conversationId).emit('message:read', {
        messageId: data.messageId,
        conversationId: data.conversationId,
        userId,
        readAt: new Date(),
      });
    } catch {
      socket.emit('error', { message: 'Erreur lecture message' });
    }
  });

  socket.on(
    'reaction:add',
    async (data: { conversationId: string; messageId: string; input: AddReactionInput }) => {
      try {
        await chatService.addReaction(data.messageId, userId, data.input);
        io.to(data.conversationId).emit('reaction:added', {
          messageId: data.messageId,
          userId,
          emoji: data.input.emoji,
        });
      } catch {
        socket.emit('error', { message: 'Erreur réaction' });
      }
    },
  );

  socket.on(
    'reaction:remove',
    async (data: { conversationId: string; messageId: string; emoji: string }) => {
      try {
        await chatService.removeReaction(data.messageId, userId, data.emoji);
        io.to(data.conversationId).emit('reaction:removed', {
          messageId: data.messageId,
          userId,
          emoji: data.emoji,
        });
      } catch {
        socket.emit('error', { message: 'Erreur suppression réaction' });
      }
    },
  );

  // The typing flag in Redis is best effort, and skipped without Redis: the
  // event is relayed either way.
  socket.on('typing:start', (conversationId: string) => {
    // Only from a room the socket has joined, which needs being a member.
    if (!socket.rooms.has(conversationId)) return;
    redis?.set(`typing:${conversationId}:${userId}`, '1', 'EX', 5).catch(() => {});
    socket.to(conversationId).emit('user:typing', { userId, conversationId, isTyping: true });
  });

  socket.on('typing:stop', (conversationId: string) => {
    if (!socket.rooms.has(conversationId)) return;
    redis?.del(`typing:${conversationId}:${userId}`).catch(() => {});
    socket.to(conversationId).emit('user:typing', { userId, conversationId, isTyping: false });
  });

  socket.on('message:star', async (data: { conversationId: string; messageId: string }) => {
    try {
      await chatService.starMessage(data.messageId, userId);
      io.to(data.conversationId).emit('message:starred', {
        messageId: data.messageId,
        conversationId: data.conversationId,
        userId,
      });
    } catch {
      socket.emit('error', { message: 'Erreur star message' });
    }
  });

  socket.on('message:unstar', async (data: { conversationId: string; messageId: string }) => {
    try {
      await chatService.unstarMessage(data.messageId, userId);
      io.to(data.conversationId).emit('message:unstarred', {
        messageId: data.messageId,
        conversationId: data.conversationId,
        userId,
      });
    } catch {
      socket.emit('error', { message: 'Erreur unstar message' });
    }
  });

  socket.on('message:archive', async (data: { conversationId: string; messageId: string }) => {
    try {
      await chatService.archiveMessage(data.messageId, userId);
      socket.emit('message:archived', {
        messageId: data.messageId,
        conversationId: data.conversationId,
      });
    } catch {
      socket.emit('error', { message: 'Erreur archive message' });
    }
  });

  socket.on(
    'message:forward',
    async (data: { conversationId: string; messageId: string; targetConversationId: string }) => {
      try {
        const forwarded = await chatService.forwardMessage(
          data.messageId,
          data.targetConversationId,
          userId,
          userRole,
        );
        io.to(data.targetConversationId).emit('message:new', forwarded);
      } catch {
        socket.emit('error', { message: 'Erreur forward message' });
      }
    },
  );
}
