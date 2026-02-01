import { Router } from 'express'
import db from '../db.js'
import { authMiddleware } from '../auth.js'

const router = Router()

router.use(authMiddleware)

router.get('/', (req, res) => {
  const userId = req.user.id
  const friends = db.prepare(`
    SELECT u.id, u.username, u.email, u.avatar_url
    FROM users u
    INNER JOIN friendships f ON (f.friend_id = u.id AND f.user_id = ? AND f.status = 'accepted')
       OR (f.user_id = u.id AND f.friend_id = ? AND f.status = 'accepted')
    WHERE u.id != ?
  `).all(userId, userId, userId)
  res.json(friends)
})

router.get('/requests', (req, res) => {
  const userId = req.user.id
  const requests = db.prepare(`
    SELECT fr.id, fr.from_user_id, fr.to_user_id, fr.status, fr.created_at,
           u.username as from_username
    FROM friend_requests fr
    JOIN users u ON u.id = fr.from_user_id
    WHERE fr.to_user_id = ? AND fr.status = 'pending'
  `).all(userId)
  res.json(requests)
})

router.post('/request', (req, res) => {
  const userId = req.user.id
  const { to_user_id } = req.body
  if (!to_user_id) return res.status(400).json({ error: 'to_user_id required' })
  const targetId = parseInt(to_user_id, 10)
  if (targetId === userId) return res.status(400).json({ error: 'Cannot send request to yourself' })
  const target = db.prepare('SELECT id FROM users WHERE id = ?').get(targetId)
  if (!target) return res.status(404).json({ error: 'User not found' })
  const existing = db.prepare('SELECT id FROM friendships WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)').get(userId, targetId, targetId, userId)
  if (existing) return res.status(400).json({ error: 'Already friends' })
  const pendingReq = db.prepare('SELECT id FROM friend_requests WHERE from_user_id = ? AND to_user_id = ? AND status = ?').get(userId, targetId, 'pending')
  if (pendingReq) return res.status(400).json({ error: 'Friend request already sent' })
  db.prepare('INSERT OR IGNORE INTO friend_requests (from_user_id, to_user_id, status) VALUES (?, ?, ?)').run(userId, targetId, 'pending')
  res.json({ success: true })
})

router.post('/accept/:id', (req, res) => {
  const userId = req.user.id
  const requestId = parseInt(req.params.id, 10)
  const reqRow = db.prepare('SELECT * FROM friend_requests WHERE id = ? AND to_user_id = ? AND status = ?').get(requestId, userId, 'pending')
  if (!reqRow) return res.status(404).json({ error: 'Request not found' })
  db.prepare('UPDATE friend_requests SET status = ? WHERE id = ?').run('accepted', requestId)
  db.prepare('INSERT INTO friendships (user_id, friend_id, status) VALUES (?, ?, ?)').run(reqRow.from_user_id, reqRow.to_user_id, 'accepted')
  db.prepare('INSERT INTO friendships (user_id, friend_id, status) VALUES (?, ?, ?)').run(reqRow.to_user_id, reqRow.from_user_id, 'accepted')
  res.json({ success: true })
})

router.post('/reject/:id', (req, res) => {
  const userId = req.user.id
  const requestId = parseInt(req.params.id, 10)
  const result = db.prepare('UPDATE friend_requests SET status = ? WHERE id = ? AND to_user_id = ? AND status = ?').run('rejected', requestId, userId, 'pending')
  if (result.changes === 0) return res.status(404).json({ error: 'Request not found' })
  res.json({ success: true })
})

export default router
