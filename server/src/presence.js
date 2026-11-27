import jwt from 'jsonwebtoken';
import env from './config/env.js';
import { store } from './store.js';

const heartbeatMs = Number(process.env.PRESENCE_HEARTBEAT_MS || 30_000);
const sessions = new Map();
let activeIo = null;

function snapshot() {
  return Object.fromEntries([...sessions.entries()].map(([userId, userSessions]) => [userId, {
    status: userSessions.size ? 'live' : 'offline',
    lastActiveAt: Math.max(...[...userSessions.values()].map((session) => session.lastActiveAt))
  }]));
}

function broadcast(io) {
  io.emit('presence:snapshot', snapshot());
}

export function attachPresence(io) {
  activeIo = io;
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const payload = jwt.verify(token, env.jwtSecret);
      if (!store.users.has(payload.userId)) return next(new Error('User not found'));
      socket.userId = payload.userId;
      next();
    } catch {
      next(new Error('Authentication required'));
    }
  });

  io.on('connection', (socket) => {
    const userSessions = sessions.get(socket.userId) || new Map();
    userSessions.set(socket.id, { lastActiveAt: Date.now() });
    sessions.set(socket.userId, userSessions);
    broadcast(io);

    socket.on('presence:heartbeat', () => {
      const currentSessions = sessions.get(socket.userId);
      const session = currentSessions?.get(socket.id);
      if (session) session.lastActiveAt = Date.now();
    });

    socket.on('conversation:join', ({ conversationId }) => {
    	const conversation = store.conversations.get(conversationId);
    	if (conversation?.userIds.includes(socket.userId)) socket.join(`conversation:${conversationId}`);
    });

    socket.on('typing:start', ({ conversationId }) => {
    	const conversation = store.conversations.get(conversationId);
    	if (conversation?.userIds.includes(socket.userId)) socket.to(`conversation:${conversationId}`).emit('typing:start', { conversationId, userId: socket.userId });
    });

    socket.on('typing:stop', ({ conversationId }) => {
    	const conversation = store.conversations.get(conversationId);
    	if (conversation?.userIds.includes(socket.userId)) socket.to(`conversation:${conversationId}`).emit('typing:stop', { conversationId, userId: socket.userId });
    });

    socket.on('call:offer', ({ recipientId, callId, kind, sdp }) => {
    	if (!recipientId || !callId || !sdp) return;
    	const [firstId, secondId] = [socket.userId, recipientId].sort();
    	if (!store.conversations.has(`${firstId}:${secondId}`)) return socket.emit('call:unavailable', { callId });
    	if (store.blocks.get(`${socket.userId}:${recipientId}`) || store.blocks.get(`${recipientId}:${socket.userId}`)) return socket.emit('call:unavailable', { callId });
    	const recipientSession = sessions.get(recipientId);
    	if (!recipientSession?.size) return socket.emit('call:unavailable', { callId });
    	 store.callHistory.set(callId, { id: callId, callerId: socket.userId, recipientId, kind, status: 'RINGING', startedAt: new Date().toISOString(), endedAt: null });
    	io.to([...recipientSession.keys()].map((socketId) => socketId)).emit('call:offer', { callId, kind, sdp, callerId: socket.userId });
    });

    socket.on('call:answer', ({ callerId, callId, sdp }) => {
      const call = store.callHistory.get(callId);
      if (call) call.status = 'CONNECTED';
    	const callerSessions = sessions.get(callerId);
    	if (callerSessions?.size) io.to([...callerSessions.keys()].map((socketId) => socketId)).emit('call:answer', { callId, sdp, answeredBy: socket.userId });
    });

    socket.on('call:ice', ({ recipientId, callId, candidate }) => {
    	const recipientSessions = sessions.get(recipientId);
    	if (recipientSessions?.size) io.to([...recipientSessions.keys()].map((socketId) => socketId)).emit('call:ice', { callId, candidate, fromUserId: socket.userId });
    });

    socket.on('call:reject', ({ callerId, callId }) => {
    	 const call = store.callHistory.get(callId);
    	 if (call) { call.status = 'REJECTED'; call.endedAt = new Date().toISOString(); }
    	const callerSessions = sessions.get(callerId);
    	if (callerSessions?.size) io.to([...callerSessions.keys()].map((socketId) => socketId)).emit('call:reject', { callId, rejectedBy: socket.userId });
    });

    socket.on('call:end', ({ recipientId, callId }) => {
      const call = store.callHistory.get(callId);
      if (call) { call.status = call.status === 'CONNECTED' ? 'ENDED' : call.status; call.endedAt = new Date().toISOString(); }
    	const recipientSessions = sessions.get(recipientId);
    	if (recipientSessions?.size) io.to([...recipientSessions.keys()].map((socketId) => socketId)).emit('call:end', { callId, endedBy: socket.userId });
    });

    socket.on('disconnect', () => {
      const currentSessions = sessions.get(socket.userId);
      currentSessions?.delete(socket.id);
      if (currentSessions?.size === 0) sessions.delete(socket.userId);
      broadcast(io);
    });
  });

  const cleanup = setInterval(() => {
    const cutoff = Date.now() - heartbeatMs * 2;
    for (const [userId, userSessions] of sessions.entries()) {
      for (const [socketId, session] of userSessions.entries()) if (session.lastActiveAt < cutoff) userSessions.delete(socketId);
      if (userSessions.size === 0) sessions.delete(userId);
    }
    broadcast(io);
  }, heartbeatMs);
  cleanup.unref();
}

export function emitRealtime(userId, event, payload) {
	const userSessions = sessions.get(userId);
	if (!activeIo || !userSessions?.size) return;
	activeIo.to([...userSessions.keys()].map((socketId) => socketId)).emit(event, payload);
}

export { heartbeatMs, snapshot };