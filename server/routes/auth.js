import { Router } from 'express'
import bcrypt from 'bcryptjs'
import db from '../db.js'
import { generateToken, authMiddleware } from '../auth.js'

const router = Router()

router.post('/register', (req, res) => {
  const { email, username, password } = req.body
  if (!email || !username || !password) {
    return res.status(400).json({ error: 'Email, username, and password are required' })
  }
  const trimmedUsername = username.trim().toLowerCase()
  if (trimmedUsername.length < 3) {
    return res.status(400).json({ error: 'Username must be at least 3 characters' })
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' })
  }
  const existingUser = db.prepare('SELECT id FROM users WHERE LOWER(username) = ? OR LOWER(email) = ?').get(trimmedUsername, email.toLowerCase())
  if (existingUser) {
    const byUsername = db.prepare('SELECT id FROM users WHERE LOWER(username) = ?').get(trimmedUsername)
    const byEmail = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email.toLowerCase())
    if (byUsername) return res.status(400).json({ error: 'Username is already taken' })
    if (byEmail) return res.status(400).json({ error: 'Email is already registered' })
  }
  const hashedPassword = bcrypt.hashSync(password, 10)
  try {
    const result = db.prepare('INSERT INTO users (email, username, password) VALUES (?, ?, ?)').run(
      email.toLowerCase(),
      trimmedUsername,
      hashedPassword
    )
    const user = db.prepare('SELECT id, email, username, avatar_url, about, created_at FROM users WHERE id = ?').get(result.lastInsertRowid)
    const token = generateToken(user)
    res.json({ user: { id: user.id, email: user.email, username: user.username, avatar_url: user.avatar_url, about: user.about }, token })
  } catch (e) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(400).json({ error: 'Username or email already exists' })
    }
    throw e
  }
})

router.post('/login', (req, res) => {
  const { email, password } = req.body
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' })
  }
  const user = db.prepare('SELECT id, email, username, password, avatar_url, about FROM users WHERE LOWER(email) = ?').get(email.toLowerCase())
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password' })
  }
  if (!bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: 'Invalid email or password' })
  }
  const { password: _, ...safeUser } = user
  const token = generateToken(safeUser)
  res.json({ user: safeUser, token })
})

router.get('/me', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT id, email, username, avatar_url, about, created_at FROM users WHERE id = ?').get(req.user.id)
  if (!user) return res.status(404).json({ error: 'User not found' })
  res.json(user)
})

export default router
