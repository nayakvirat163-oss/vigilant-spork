import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useSocket } from '../context/SocketContext'
import api from '../api'
import CallModal from '../components/CallModal'
import './Dashboard.css'

const VIEW_DM = 'dm'
const VIEW_SERVERS = 'servers'
const VIEW_FRIENDS = 'friends'

export default function Dashboard() {
  const { user, logout } = useAuth()
  const socket = useSocket()
  const navigate = useNavigate()
  const [channelsOpen, setChannelsOpen] = useState(false)
  const [view, setView] = useState(VIEW_DM)
  const [friends, setFriends] = useState([])
  const [friendRequests, setFriendRequests] = useState([])
  const [servers, setServers] = useState([])
  const [activeChat, setActiveChat] = useState(null)
  const [messages, setMessages] = useState([])
  const [inputValue, setInputValue] = useState('')
  const [typing, setTyping] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [showAddFriend, setShowAddFriend] = useState(false)
  const [showCreateServer, setShowCreateServer] = useState(false)
  const [showJoinServer, setShowJoinServer] = useState(false)
  const [serverName, setServerName] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [error, setError] = useState('')
  const [activeCall, setActiveCall] = useState(null)
  const [incomingCall, setIncomingCall] = useState(null)
  const messagesEndRef = useRef(null)

  const scrollToBottom = () => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  useEffect(() => {
    loadFriends()
    loadFriendRequests()
    loadServers()
  }, [])

  const loadFriends = () => api('/friends').then(setFriends).catch(() => setFriends([]))
  const loadFriendRequests = () => api('/friends/requests').then(setFriendRequests).catch(() => setFriendRequests([]))
  const loadServers = () => api('/servers').then(setServers).catch(() => setServers([]))

  const searchUsers = async () => {
    if (!searchQuery.trim() || searchQuery.length < 2) return
    setSearching(true)
    try {
      const res = await api(`/users/search?q=${encodeURIComponent(searchQuery)}`)
      setSearchResults(res)
    } catch {
      setSearchResults([])
    } finally {
      setSearching(false)
    }
  }

  const sendFriendRequest = async (toUserId) => {
    try {
      await api('/friends/request', { method: 'POST', body: JSON.stringify({ to_user_id: toUserId }) })
      setSearchResults((prev) => prev.filter((u) => u.id !== toUserId))
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }

  const acceptRequest = async (id) => {
    await api(`/friends/accept/${id}`, { method: 'POST' })
    loadFriendRequests()
    loadFriends()
  }

  const rejectRequest = async (id) => {
    await api(`/friends/reject/${id}`, { method: 'POST' })
    loadFriendRequests()
  }

  const createServer = async (e) => {
    e?.preventDefault()
    if (!serverName.trim()) return
    try {
      const server = await api('/servers', { method: 'POST', body: JSON.stringify({ name: serverName.trim() }) })
      loadServers()
      setShowCreateServer(false)
      setServerName('')
      setActiveChat({ type: 'server', ...server })
      if (server.invite_code) {
        alert(`Server created! Share this invite code with others: ${server.invite_code}`)
      }
      setView(VIEW_SERVERS)
    } catch (e) {
      setError(e.message)
    }
  }

  const joinServer = async (e) => {
    e?.preventDefault()
    if (!inviteCode.trim()) return
    try {
      const { server } = await api('/servers/join', { method: 'POST', body: JSON.stringify({ invite_code: inviteCode.trim().toLowerCase() }) })
      loadServers()
      setShowJoinServer(false)
      setInviteCode('')
      setError('')
      if (server) {
        setActiveChat({ type: 'server', ...server })
        setView(VIEW_SERVERS)
        setChannelsOpen(false)
      }
    } catch (e) {
      setError(e.message)
    }
  }

  useEffect(() => {
    if (!activeChat) {
      setMessages([])
      return
    }
    if (activeChat.type === 'dm') {
      api(`/messages/dm/${activeChat.id}`).then(setMessages).catch(() => setMessages([]))
    } else if (activeChat.type === 'server') {
      api(`/servers/${activeChat.id}/messages`).then(setMessages).catch(() => setMessages([]))
    }
  }, [activeChat])

  useEffect(() => {
    if (!socket) return
    socket.on('dm', (msg) => {
      if (
        activeChat?.type === 'dm' &&
        (msg.sender_id === activeChat.id || msg.receiver_id === activeChat.id)
      ) {
        setMessages((prev) => [...prev, { ...msg, sender_id: msg.sender_id, username: msg.username }])
      }
    })
    socket.on('server_message', (msg) => {
      if (activeChat?.type === 'server' && msg.server_id === activeChat.id) {
        setMessages((prev) => [...prev, msg])
      }
    })
    socket.on('typing_dm', (data) => {
      if (activeChat?.type === 'dm' && data.fromUserId === activeChat.id) {
        setTyping(data.username)
      }
    })
    socket.on('typing_server', (data) => {
      if (activeChat?.type === 'server' && data.serverId === activeChat.id) {
        setTyping(data.username)
      }
    })
    socket.on('call_signal', ({ from, type, payload }) => {
      if (type === 'offer' && from.userId !== user?.id) {
        setIncomingCall({ from, mode: 'video', payload })
      }
    })
    socket.on('message_deleted', ({ type: delType, messageId, serverId }) => {
      setMessages((prev) => prev.filter((m) => m.id !== messageId))
    })
    return () => {
      socket.off('dm')
      socket.off('server_message')
      socket.off('typing_dm')
      socket.off('typing_server')
      socket.off('call_signal')
      socket.off('message_deleted')
    }
  }, [socket, activeChat, user?.id])

  useEffect(() => {
    if (!socket || !activeChat) return
    if (activeChat.type === 'dm') {
      socket.emit('join_dm', activeChat.id)
    } else if (activeChat.type === 'server') {
      socket.emit('join_server', activeChat.id)
    }
  }, [socket, activeChat])

  const handleSend = (e) => {
    e?.preventDefault()
    const trimmed = inputValue.trim()
    if (!trimmed || !socket) return
    if (activeChat?.type === 'dm') {
      socket.emit('dm', { toUserId: activeChat.id, content: trimmed })
    } else if (activeChat?.type === 'server') {
      socket.emit('server_message', { serverId: activeChat.id, content: trimmed })
    }
    setInputValue('')
    setTyping(null)
  }

  const deleteMessage = async (msg) => {
    if (msg.sender_id !== user?.id) return
    try {
      if (activeChat?.type === 'dm') {
        await api(`/messages/dm/${msg.id}`, { method: 'DELETE' })
      } else {
        await api(`/messages/server/${activeChat.id}/${msg.id}`, { method: 'DELETE' })
      }
      setMessages((prev) => prev.filter((m) => m.id !== msg.id))
    } catch (_) {}
  }

  const startCall = (mode) => {
    if (activeChat?.type === 'dm') {
      setActiveCall({ mode, target: activeChat.id })
    } else if (activeChat?.type === 'server') {
      setActiveCall({ mode, target: { serverId: activeChat.id } })
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const startTyping = () => {
    if (!socket || !activeChat) return
    if (activeChat.type === 'dm') socket.emit('typing_dm', { toUserId: activeChat.id })
    else socket.emit('typing_server', { serverId: activeChat.id })
  }

  const displayName = activeChat
    ? activeChat.type === 'dm'
      ? friends.find((f) => f.id === activeChat.id)?.username || activeChat.username || 'User'
      : activeChat.name || 'Server'
    : null

  return (
    <div className="dashboard">
      <aside className="sidebar">
        <div
          className={`sidebar-icon ${view === VIEW_DM ? 'active' : ''}`}
          onClick={() => setView(VIEW_DM)}
          title="Direct Messages"
        >
          💬
        </div>
        <div
          className={`sidebar-icon ${view === VIEW_SERVERS ? 'active' : ''}`}
          onClick={() => setView(VIEW_SERVERS)}
          title="Servers"
        >
          🏠
        </div>
        <div
          className={`sidebar-icon ${view === VIEW_FRIENDS ? 'active' : ''}`}
          onClick={() => setView(VIEW_FRIENDS)}
          title="Friends"
        >
          👥
        </div>
        <div className="sidebar-divider" />
        <div
          className="sidebar-user"
          onClick={() => navigate('/profile')}
          title="Profile"
          style={{ cursor: 'pointer' }}
        >
          {user?.avatar_url ? (
            <img src={user.avatar_url} alt="" className="sidebar-user-avatar" />
          ) : (
            user?.username?.slice(0, 2).toUpperCase() || '?'
          )}
        </div>
      </aside>

      <aside className={`channels-panel ${channelsOpen ? 'open' : ''}`}>
        {view === VIEW_DM && (
          <>
            <div className="channels-header">Direct Messages</div>
            <button className="add-btn" onClick={() => setShowAddFriend(true)}>
              + Add Friend
            </button>
            <div className="channels-list">
              {friends.map((f) => (
                <div
                  key={f.id}
                  className={`channel-item ${activeChat?.type === 'dm' && activeChat?.id === f.id ? 'active' : ''}`}
                  onClick={() => {
                    setActiveChat({ type: 'dm', id: f.id, username: f.username })
                    setChannelsOpen(false)
                  }}
                >
                  <div className="channel-avatar">
                  {f.avatar_url ? (
                    <img src={f.avatar_url} alt="" className="channel-avatar-img" />
                  ) : (
                    f.username?.slice(0, 2).toUpperCase()
                  )}
                </div>
                  <div className="channel-info">
                    <div className="channel-name">{f.username}</div>
                  </div>
                </div>
              ))}
              {friends.length === 0 && (
                <div className="empty-state">No friends yet. Add friends to message them.</div>
              )}
            </div>
          </>
        )}
        {view === VIEW_SERVERS && (
          <>
            <div className="channels-header">Servers</div>
            <button className="add-btn" onClick={() => setShowCreateServer(true)}>
              + Create Server
            </button>
            <button className="add-btn secondary" onClick={() => setShowJoinServer(true)}>
              Join Server
            </button>
            <div className="channels-list">
              {servers.map((s) => (
                <div
                  key={s.id}
                  className={`channel-item ${activeChat?.type === 'server' && activeChat?.id === s.id ? 'active' : ''}`}
                  onClick={() => {
                    setActiveChat({ type: 'server', id: s.id, name: s.name })
                    setChannelsOpen(false)
                  }}
                >
                  <div className="channel-avatar server">{s.name?.slice(0, 2).toUpperCase()}</div>
                  <div className="channel-info">
                    <div className="channel-name">{s.name}</div>
                  </div>
                </div>
              ))}
              {servers.length === 0 && (
                <div className="empty-state">No servers. Create or join one.</div>
              )}
            </div>
          </>
        )}
        {view === VIEW_FRIENDS && (
          <>
            <div className="channels-header">Friends</div>
            <div className="channels-list">
              {friends.map((f) => (
                <div
                  key={f.id}
                  className="channel-item"
                  onClick={() => {
                    setActiveChat({ type: 'dm', id: f.id, username: f.username })
                    setChannelsOpen(false)
                  }}
                >
                  <div className="channel-avatar">
                  {f.avatar_url ? (
                    <img src={f.avatar_url} alt="" className="channel-avatar-img" />
                  ) : (
                    f.username?.slice(0, 2).toUpperCase()
                  )}
                </div>
                  <div className="channel-info">
                    <div className="channel-name">{f.username}</div>
                  </div>
                </div>
              ))}
              {friendRequests.length > 0 && (
                <div className="requests-section">
                  <div className="requests-title">Friend Requests</div>
                  {friendRequests.map((r) => (
                    <div key={r.id} className="request-item">
                      <span>{r.from_username}</span>
                      <div>
                        <button className="btn-sm accept" onClick={() => acceptRequest(r.id)}>Accept</button>
                        <button className="btn-sm reject" onClick={() => rejectRequest(r.id)}>Reject</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </aside>

      {channelsOpen && (
        <div
          className="channels-overlay"
          onClick={() => setChannelsOpen(false)}
          aria-hidden="true"
        />
      )}
      <main className="chat-area">
        {activeChat ? (
          <>
            <header className="chat-header">
              <button
                className="menu-toggle"
                onClick={() => setChannelsOpen(!channelsOpen)}
                aria-label="Toggle menu"
              >
                ☰
              </button>
              <span className="chat-header-title">{displayName}</span>
              <div className="chat-header-actions">
                <button className="call-btn" onClick={() => startCall('voice')} title="Voice call">📞</button>
                <button className="call-btn" onClick={() => startCall('video')} title="Video call">📹</button>
              </div>
              <span className="online-badge">● Online</span>
            </header>
            <div className="chat-messages">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className="message"
                  onContextMenu={(e) => {
                    if (msg.sender_id === user?.id) {
                      e.preventDefault()
                      if (window.confirm('Delete this message?')) deleteMessage(msg)
                    }
                  }}
                >
                  <div className="message-avatar">{msg.username?.slice(0, 2).toUpperCase()}</div>
                  <div className="message-content">
                    <div className="message-header">
                      <span className="message-author">{msg.username}</span>
                      <span className="message-time">
                        {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      {msg.sender_id === user?.id && (
                        <button className="msg-delete-btn" onClick={() => deleteMessage(msg)} title="Delete">✕</button>
                      )}
                    </div>
                    <div className="message-text">{msg.content}</div>
                  </div>
                </div>
              ))}
              {typing && (
                <div className="typing-indicator">
                  <div className="typing-dots">
                    <span />
                    <span />
                    <span />
                  </div>
                  <span>{typing} is typing...</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
            <div className="chat-input-area">
              <form onSubmit={handleSend}>
                <div className="chat-input-wrapper">
                  <textarea
                    className="chat-input"
                    placeholder={`Message ${displayName}`}
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    onKeyDown={handleKeyDown}
                    onInput={startTyping}
                    rows={1}
                  />
                </div>
              </form>
            </div>
          </>
        ) : (
          <>
            <header className="chat-header">
              <button
                className="menu-toggle"
                onClick={() => setChannelsOpen(!channelsOpen)}
                aria-label="Toggle menu"
              >
                ☰
              </button>
            </header>
            <div className="chat-placeholder">
            <h2>Welcome to Vortex</h2>
            <p>
              {view === VIEW_DM && 'Select a friend to start messaging, or add new friends.'}
              {view === VIEW_SERVERS && 'Select a server or create/join one to chat in groups.'}
              {view === VIEW_FRIENDS && 'Manage friends and accept pending requests.'}
            </p>
            </div>
          </>
        )}
      </main>

      {showAddFriend && (
        <div className="modal-overlay" onClick={() => setShowAddFriend(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Add Friend</h3>
            <p>Find users by username (min 2 characters)</p>
            <div className="search-row">
              <input
                type="text"
                placeholder="Search username..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && searchUsers()}
              />
              <button onClick={searchUsers} disabled={searching}>
                {searching ? 'Searching...' : 'Search'}
              </button>
            </div>
            {error && <div className="auth-error">{error}</div>}
            <div className="search-results">
              {searchResults.map((u) => (
                <div key={u.id} className="search-result-item">
                  <span>{u.username}</span>
                  <button onClick={() => sendFriendRequest(u.id)}>Send Request</button>
                </div>
              ))}
            </div>
            <button className="modal-close" onClick={() => setShowAddFriend(false)}>
              Close
            </button>
          </div>
        </div>
      )}

      {showCreateServer && (
        <div className="modal-overlay" onClick={() => setShowCreateServer(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Create Server</h3>
            <form onSubmit={createServer}>
              <input
                type="text"
                placeholder="Server name"
                value={serverName}
                onChange={(e) => setServerName(e.target.value)}
                required
              />
              {error && <div className="auth-error">{error}</div>}
              <button type="submit">Create</button>
            </form>
            <button className="modal-close" onClick={() => setShowCreateServer(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {showJoinServer && (
        <div className="modal-overlay" onClick={() => setShowJoinServer(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Join Server</h3>
            <p>Enter the invite code shared by the server owner</p>
            <form onSubmit={joinServer}>
              <input
                type="text"
                placeholder="Invite code"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                required
              />
              {error && <div className="auth-error">{error}</div>}
              <button type="submit">Join</button>
            </form>
            <button className="modal-close" onClick={() => setShowJoinServer(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {activeCall && (
        <CallModal
          mode={activeCall.mode}
          target={activeCall.target}
          onClose={() => setActiveCall(null)}
          localUsername={user?.username}
        />
      )}

      {incomingCall && (
        <CallModal
          mode={incomingCall.mode}
          target={incomingCall.from.userId}
          onClose={() => setIncomingCall(null)}
          localUsername={user?.username}
          isIncoming
          caller={incomingCall.from}
          pendingOffer={incomingCall.payload}
        />
      )}
    </div>
  )
}
