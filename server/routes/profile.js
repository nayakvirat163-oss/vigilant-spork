import { Router } from 'express'
import db from '../db.js'
import { authMiddleware } from '../auth.js'

const router = Router()

router.use(authMiddleware)

router.get('/:userId', (req, res) => {
  const userId = parseInt(req.params.userId, 10)
  const user = db.prepare('SELECT id, username, avatar_url, about, created_at FROM users WHERE id = ?').get(userId)
  if (!user) return res.status(404).json({ error: 'User not found' })
  res.json(user)
})

router.patch('/me', (req, res) => {
  const userId = req.user.id
  const { avatar_url, about } = req.body
  const updates = []
  const values = []
  if (avatar_url !== undefined) {
    updates.push('avatar_url = ?')
    values.push(avatar_url)
  }
  if (about !== undefined) {
    updates.push('about = ?')
    values.push(String(about).slice(0, 500))
  }
  if (updates.length === 0) return res.status(400).json({ error: 'No updates provided' })
  values.push(userId)
  db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...values)
  const user = db.prepare('SELECT id, username, email, avatar_url, about, created_at FROM users WHERE id = ?').get(userId)
  res.json(user)
})

export default router
