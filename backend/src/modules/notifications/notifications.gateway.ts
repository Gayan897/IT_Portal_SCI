import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';

@WebSocketGateway({
  cors: {
    origin: true,
    credentials: true,
  },
})
export class NotificationsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(NotificationsGateway.name);

  @WebSocketServer()
  server: Server;

  private userSockets: Map<string, string[]> = new Map();

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
    for (const [userId, sockets] of this.userSockets.entries()) {
      const filtered = sockets.filter((id) => id !== client.id);
      if (filtered.length > 0) {
        this.userSockets.set(userId, filtered);
      } else {
        this.userSockets.delete(userId);
      }
    }
  }

  @SubscribeMessage('authenticate')
  handleAuthenticate(client: Socket, payload: { userId: string }) {
    if (!payload?.userId) return;
    const existing = this.userSockets.get(payload.userId) || [];
    if (!existing.includes(client.id)) {
      this.userSockets.set(payload.userId, [...existing, client.id]);
    }
    client.join(`user:${payload.userId}`);
    this.logger.log(`User ${payload.userId} authenticated on socket ${client.id}`);
  }

  emitToUser(userId: string, event: string, data: any) {
    if (this.server && userId) {
      this.server.to(`user:${userId}`).emit(event, data);
    }
  }

  emitToUsers(userIds: string[], event: string, data: any) {
    if (!this.server) return;
    for (const userId of new Set(userIds.filter(Boolean))) {
      this.server.to(`user:${userId}`).emit(event, data);
    }
  }

  broadcast(event: string, data: any) {
    if (this.server) {
      this.server.emit(event, data);
    }
  }
}
