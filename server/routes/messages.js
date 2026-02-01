import { Router } from 'express'
import db from '../db.js'
import { authMiddleware } from '../auth.js'
import { getIo } from '../socketIo.js'

const router = Router()

router.use(authMiddleware)

function areFriends(userId, otherId) {
  const row = db.prepare(`
    SELECT id FROM friendships
    WHERE ((user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?))
    AND status = 'accepted'
  `).get(userId, otherId, otherId, userId)
  return !!row
}

router.get('/dm/:otherUserId', (req, res) => {
  const userId = req.user.id
  const otherId = parseInt(req.params.otherUserId, 10)
  if (!areFriends(userId, otherId)) {
    return res.status(403).json({ error: 'Must be friends to message' })
  }
  const messages = db.prepare(`
    SELECT dm.id, dm.sender_id, dm.receiver_id, dm.content, dm.created_at, u.username
    FROM direct_messages dm
    JOIN users u ON u.id = dm.sender_id
    WHERE (dm.sender_id = ? AND dm.receiver_id = ?) OR (dm.sender_id = ? AND dm.receiver_id = ?)
    ORDER BY dm.created_at ASC
    LIMIT 100
  `).all(userId, otherId, otherId, userId)
  res.json(messages)
})

router.delete('/dm/:messageId', (req, res) => {
  const userId = req.user.id
  const messageId = parseInt(req.params.messageId, 10)
  const msg = db.prepare('SELECT * FROM direct_messages WHERE id = ?').get(messageId)
  if (!msg) return res.status(404).json({ error: 'Message not found' })
  if (msg.sender_id !== userId) return res.status(403).json({ error: 'Can only delete your own messages' })
  db.prepare('DELETE FROM direct_messages WHERE id = ?').run(messageId)
  const io = getIo()
  if (io) {
    const room = `dm:${[msg.sender_id, msg.receiver_id].sort().join('-')}`
    io.to(room).emit('message_deleted', { type: 'dm', messageId })
  }
  res.json({ success: true })
})

router.delete('/server/:serverId/:messageId', (req, res) => {
  const userId = req.user.id
  const serverId = parseInt(req.params.serverId, 10)
  const messageId = parseInt(req.params.messageId, 10)
  const msg = db.prepare('SELECT * FROM server_messages WHERE id = ? AND server_id = ?').get(messageId, serverId)
  if (!msg) return res.status(404).json({ error: 'Message not found' })
  if (msg.sender_id !== userId) return res.status(403).json({ error: 'Can only delete your own messages' })
  db.prepare('DELETE FROM server_messages WHERE id = ?').run(messageId)
  const io = getIo()
  if (io) io.to(`server:${serverId}`).emit('message_deleted', { type: 'server', serverId, messageId })
  res.json({ success: true })
})

export default router
