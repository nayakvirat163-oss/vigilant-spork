import { Router } from 'express'
import db from '../db.js'
import { authMiddleware } from '../auth.js'

const router = Router()

router.get('/search', authMiddleware, (req, res) => {
  const { q } = req.query
  if (!q || q.trim().length < 2) {
    return res.status(400).json({ error: 'Search query must be at least 2 characters' })
  }
  const currentUserId = req.user.id
  const pattern = `%${q.trim().toLowerCase()}%`
  const users = db.prepare(`
    SELECT id, username, email
    FROM users
    WHERE id != ?
    AND (LOWER(username) LIKE ? OR LOWER(email) LIKE ?)
    LIMIT 20
  `).all(currentUserId, pattern, pattern)
  res.json(users.map(u => ({ id: u.id, username: u.username, email: u.email })))
})

export default router
