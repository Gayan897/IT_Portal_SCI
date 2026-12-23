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

  // =========================================================================
  // AnyDesk-Style Live Remote Desktop (RDC) WebRTC & Relay Signaling
  // =========================================================================
  private rdcRoom(sessionId?: string): string {
    return `rdc:${String(sessionId || '').replace(/[^a-zA-Z0-9_-]/g, '')}`;
  }

  @SubscribeMessage('rdc:join')
  handleRdcJoin(
    client: Socket,
    payload: { sessionId: string; role: 'tech' | 'host'; name?: string; deviceId?: string },
  ) {
    if (!payload?.sessionId) return;
    const room = this.rdcRoom(payload.sessionId);
    client.join(room);
    client.to(room).emit('rdc:peer-joined', {
      sessionId: payload.sessionId,
      role: payload.role,
      name: payload.name || (payload.role === 'tech' ? 'IT Support' : 'Employee'),
      deviceId: payload.deviceId || '',
      socketId: client.id,
    });
    this.logger.log(`RDC join room=${room} role=${payload.role} socket=${client.id}`);
  }

  @SubscribeMessage('rdc:leave')
  handleRdcLeave(client: Socket, payload: { sessionId: string; role?: string }) {
    if (!payload?.sessionId) return;
    const room = this.rdcRoom(payload.sessionId);
    client.to(room).emit('rdc:ended', {
      sessionId: payload.sessionId,
      by: payload.role || 'peer',
      reason: 'Participant disconnected',
    });
    client.leave(room);
  }

  @SubscribeMessage('rdc:accept')
  handleRdcAccept(
    client: Socket,
    payload: { sessionId: string; hostName?: string; deviceId?: string },
  ) {
    if (!payload?.sessionId) return;
    const room = this.rdcRoom(payload.sessionId);
    client.join(room);
    client.to(room).emit('rdc:accepted', {
      sessionId: payload.sessionId,
      hostName: payload.hostName || 'Employee',
      deviceId: payload.deviceId || '',
    });
  }

  @SubscribeMessage('rdc:decline')
  handleRdcDecline(
    client: Socket,
    payload: { sessionId: string; reason?: string },
  ) {
    if (!payload?.sessionId) return;
    const room = this.rdcRoom(payload.sessionId);
    client.to(room).emit('rdc:declined', {
      sessionId: payload.sessionId,
      reason: payload.reason || 'User declined the remote support request.',
    });
  }

  @SubscribeMessage('rdc:offer')
  handleRdcOffer(client: Socket, payload: { sessionId: string; sdp: any }) {
    if (!payload?.sessionId || !payload?.sdp) return;
    client.to(this.rdcRoom(payload.sessionId)).emit('rdc:offer', payload);
  }

  @SubscribeMessage('rdc:answer')
  handleRdcAnswer(client: Socket, payload: { sessionId: string; sdp: any }) {
    if (!payload?.sessionId || !payload?.sdp) return;
    client.to(this.rdcRoom(payload.sessionId)).emit('rdc:answer', payload);
  }

  @SubscribeMessage('rdc:ice')
  handleRdcIce(client: Socket, payload: { sessionId: string; candidate: any }) {
    if (!payload?.sessionId || !payload?.candidate) return;
    client.to(this.rdcRoom(payload.sessionId)).emit('rdc:ice', payload);
  }

  @SubscribeMessage('rdc:frame')
  handleRdcFrame(client: Socket, payload: { sessionId: string; imageDataUrl: string }) {
    if (!payload?.sessionId || !payload?.imageDataUrl) return;
    client.to(this.rdcRoom(payload.sessionId)).emit('rdc:frame', {
      sessionId: payload.sessionId,
      imageDataUrl: payload.imageDataUrl,
      ts: Date.now(),
    });
  }

  @SubscribeMessage('rdc:pointer')
  handleRdcPointer(
    client: Socket,
    payload: { sessionId: string; x: number; y: number; type: 'move' | 'click' | 'clear'; label?: string },
  ) {
    if (!payload?.sessionId) return;
    client.to(this.rdcRoom(payload.sessionId)).emit('rdc:pointer', payload);
  }

  @SubscribeMessage('rdc:control')
  handleRdcControl(client: Socket, payload: { sessionId: string; [key: string]: any }) {
    if (!payload?.sessionId) return;
    client.to(this.rdcRoom(payload.sessionId)).emit('rdc:control', payload);
  }

  @SubscribeMessage('rdc:chat')
  handleRdcChat(
    client: Socket,
    payload: { sessionId: string; sender: string; role: string; text: string; sentAt?: string },
  ) {
    if (!payload?.sessionId || !payload?.text) return;
    const msg = {
      ...payload,
      sentAt: payload.sentAt || new Date().toISOString(),
    };
    this.server.to(this.rdcRoom(payload.sessionId)).emit('rdc:chat', msg);
  }

  @SubscribeMessage('rdc:end')
  handleRdcEnd(client: Socket, payload: { sessionId: string; by?: string; reason?: string }) {
    if (!payload?.sessionId) return;
    const room = this.rdcRoom(payload.sessionId);
    this.server.to(room).emit('rdc:ended', {
      sessionId: payload.sessionId,
      by: payload.by || 'peer',
      reason: payload.reason || 'Session ended',
    });
  }
}
