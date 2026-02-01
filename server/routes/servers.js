import { Router } from 'express'
import db from '../db.js'
import { authMiddleware } from '../auth.js'

const router = Router()

router.use(authMiddleware)

router.get('/invite/:code', (req, res) => {
  const code = req.params.code?.trim().toLowerCase()
  if (!code) return res.status(400).json({ error: 'Invite code required' })
  const server = db.prepare('SELECT id, name FROM servers WHERE invite_code = ?').get(code)
  if (!server) return res.status(404).json({ error: 'Invalid invite code' })
  res.json(server)
})

router.get('/', (req, res) => {
  const userId = req.user.id
  const servers = db.prepare(`
    SELECT s.id, s.name, s.owner_id
    FROM servers s
    INNER JOIN server_members sm ON sm.server_id = s.id
    WHERE sm.user_id = ?
  `).all(userId)
  res.json(servers)
})

router.post('/', (req, res) => {
  const userId = req.user.id
  const { name } = req.body
  if (!name || !name.trim()) return res.status(400).json({ error: 'Server name required' })
  const inviteCode = Math.random().toString(36).slice(2, 10)
  const result = db.prepare('INSERT INTO servers (name, owner_id, invite_code) VALUES (?, ?, ?)').run(name.trim(), userId, inviteCode)
  const serverId = result.lastInsertRowid
  db.prepare('INSERT INTO server_members (server_id, user_id, role) VALUES (?, ?, ?)').run(serverId, userId, 'owner')
  const server = db.prepare('SELECT id, name, owner_id, invite_code FROM servers WHERE id = ?').get(serverId)
  res.json(server)
})


router.get('/:id', (req, res) => {
  const userId = req.user.id
  const serverId = parseInt(req.params.id, 10)
  const member = db.prepare('SELECT * FROM server_members WHERE server_id = ? AND user_id = ?').get(serverId, userId)
  if (!member) return res.status(403).json({ error: 'Not a member' })
  const server = db.prepare('SELECT id, name, owner_id FROM servers WHERE id = ?').get(serverId)
  if (!server) return res.status(404).json({ error: 'Server not found' })
  res.json(server)
})

router.post('/join', (req, res) => {
  const userId = req.user.id
  const { invite_code } = req.body
  if (!invite_code) return res.status(400).json({ error: 'Invite code required' })
  const server = db.prepare('SELECT id, name FROM servers WHERE invite_code = ?').get(invite_code.trim().toLowerCase())
  if (!server) return res.status(404).json({ error: 'Invalid invite code' })
  try {
    db.prepare('INSERT INTO server_members (server_id, user_id, role) VALUES (?, ?, ?)').run(server.id, userId, 'member')
    res.json({ server: { id: server.id, name: server.name } })
  } catch (e) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(400).json({ error: 'Already a member' })
    throw e
  }
})

router.post('/:id/join', (req, res) => {
  const userId = req.user.id
  const serverId = parseInt(req.params.id, 10)
  const server = db.prepare('SELECT id FROM servers WHERE id = ?').get(serverId)
  if (!server) return res.status(404).json({ error: 'Server not found' })
  try {
    db.prepare('INSERT INTO server_members (server_id, user_id, role) VALUES (?, ?, ?)').run(serverId, userId, 'member')
    res.json({ success: true })
  } catch (e) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(400).json({ error: 'Already a member' })
    throw e
  }
})

router.get('/:id/members', (req, res) => {
  const userId = req.user.id
  const serverId = parseInt(req.params.id, 10)
  const member = db.prepare('SELECT * FROM server_members WHERE server_id = ? AND user_id = ?').get(serverId, userId)
  if (!member) return res.status(403).json({ error: 'Not a member' })
  const members = db.prepare(`
    SELECT u.id, u.username, sm.role
    FROM server_members sm
    JOIN users u ON u.id = sm.user_id
    WHERE sm.server_id = ?
  `).all(serverId)
  res.json(members)
})

router.get('/:id/messages', (req, res) => {
  const userId = req.user.id
  const serverId = parseInt(req.params.id, 10)
  const member = db.prepare('SELECT * FROM server_members WHERE server_id = ? AND user_id = ?').get(serverId, userId)
  if (!member) return res.status(403).json({ error: 'Not a member' })
  const messages = db.prepare(`
    SELECT sm.id, sm.server_id, sm.sender_id, sm.content, sm.created_at, u.username
    FROM server_messages sm
    JOIN users u ON u.id = sm.sender_id
    WHERE sm.server_id = ?
    ORDER BY sm.created_at ASC
    LIMIT 100
  `).all(serverId)
  res.json(messages)
})

export default router
