import { createServer } from 'http'
import { Server } from 'socket.io'
import express from 'express'
import cors from 'cors'
import db from './db.js'
import { verifyToken } from './auth.js'
import authRoutes from './routes/auth.js'
import userRoutes from './routes/users.js'
import friendRoutes from './routes/friends.js'
import serverRoutes from './routes/servers.js'
import messageRoutes from './routes/messages.js'
import profileRoutes from './routes/profile.js'
import { setIo } from './socketIo.js'

const app = express()
const httpServer = createServer(app)
const io = new Server(httpServer, {
  cors: { origin: ['http://localhost:5173/', 'http://127.0.0.1:5173'] },
})
setIo(io)

app.use(cors())
app.use(express.json())

app.use('/api/auth', authRoutes)
app.use('/api/users', userRoutes)
app.use('/api/friends', friendRoutes)
app.use('/api/servers', serverRoutes)
app.use('/api/messages', messageRoutes)
app.use('/api/profile', profileRoutes)

const onlineUsers = new Map()

function areFriends(userId, otherId) {
  const row = db.prepare(`
    SELECT id FROM friendships
    WHERE ((user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?))
    AND status = 'accepted'
  `).get(userId, otherId, otherId, userId)
  return !!row
}

function isServerMember(userId, serverId) {
  const row = db.prepare('SELECT id FROM server_members WHERE server_id = ? AND user_id = ?').get(serverId, userId)
  return !!row
}

io.use((socket, next) => {
  const token = socket.handshake.auth?.token
  if (!token) return next(new Error('Auth required'))
  const payload = verifyToken(token)
  if (!payload) return next(new Error('Invalid token'))
  socket.userId = payload.id
  socket.username = payload.username
  next()
})

io.on('connection', (socket) => {
  onlineUsers.set(socket.userId, socket.id)
  io.emit('user_online', { userId: socket.userId, username: socket.username })

  socket.on('dm', ({ toUserId, content }) => {
    const fromUserId = socket.userId
    if (!areFriends(fromUserId, toUserId)) return
    const result = db.prepare('INSERT INTO direct_messages (sender_id, receiver_id, content) VALUES (?, ?, ?)').run(fromUserId, toUserId, content)
    const msg = { id: result.lastInsertRowid, sender_id: fromUserId, receiver_id: toUserId, content, username: socket.username, created_at: new Date().toISOString() }
    const toSockId = onlineUsers.get(parseInt(toUserId, 10))
    if (toSockId) io.to(toSockId).emit('dm', msg)
    socket.emit('dm', msg)
  })

  socket.on('server_message', ({ serverId, content }) => {
    const userId = socket.userId
    if (!isServerMember(userId, serverId)) return
    const result = db.prepare('INSERT INTO server_messages (server_id, sender_id, content) VALUES (?, ?, ?)').run(serverId, userId, content)
    const msg = { id: result.lastInsertRowid, server_id: serverId, sender_id: userId, content, username: socket.username, created_at: new Date().toISOString() }
    io.to(`server:${serverId}`).emit('server_message', msg)
  })

  socket.on('join_server', (serverId) => {
    if (isServerMember(socket.userId, serverId)) {
      socket.join(`server:${serverId}`)
    }
  })

  socket.on('join_dm', (otherUserId) => {
    if (areFriends(socket.userId, otherUserId)) {
      socket.join(`dm:${[socket.userId, otherUserId].sort().join('-')}`)
    }
  })

  socket.on('typing_dm', ({ toUserId }) => {
    if (!areFriends(socket.userId, toUserId)) return
    const toSockId = onlineUsers.get(parseInt(toUserId, 10))
    if (toSockId) io.to(toSockId).emit('typing_dm', { fromUserId: socket.userId, username: socket.username })
  })

  socket.on('typing_server', ({ serverId }) => {
    if (!isServerMember(socket.userId, serverId)) return
    socket.to(`server:${serverId}`).emit('typing_server', { serverId, userId: socket.userId, username: socket.username })
  })

  socket.on('call_signal', ({ to, type, payload }) => {
    const from = { userId: socket.userId, username: socket.username }
    if (typeof to === 'object' && to?.serverId) {
      socket.to(`call:server:${to.serverId}`).emit('call_signal', { from, type, payload })
    } else {
      const targetId = parseInt(to, 10)
      if (areFriends(socket.userId, targetId)) {
        const toSock = onlineUsers.get(targetId)
        if (toSock) io.to(toSock).emit('call_signal', { from, type, payload })
      }
    }
  })

  socket.on('call_join_room', ({ serverId }) => {
    if (isServerMember(socket.userId, serverId)) {
      socket.join(`call:server:${serverId}`)
      const room = `call:server:${serverId}`
      socket.to(room).emit('call_peer_joined', { userId: socket.userId, username: socket.username })
    }
  })

  socket.on('call_leave_room', ({ serverId }) => {
    socket.leave(`call:server:${serverId}`)
    io.to(`call:server:${serverId}`).emit('call_peer_left', { userId: socket.userId })
  })

  socket.on('disconnect', () => {
    onlineUsers.delete(socket.userId)
    io.emit('user_offline', { userId: socket.userId })
  })
})

// const PORT = process.env.PORT || 3001
const PORT = process.env.PORT || 5177
httpServer.listen(PORT, () => {
  console.log(`Vortex server running on http://localhost:${PORT}/`)
})
