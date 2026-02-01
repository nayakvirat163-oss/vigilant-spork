import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import api from '../api'
import './Profile.css'

export default function Profile() {
  const { userId } = useParams()
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const isOwn = !userId || parseInt(userId, 10) === user?.id
  const [profile, setProfile] = useState(null)
  const [editing, setEditing] = useState(false)
  const [about, setAbout] = useState('')
  const [avatarInput, setAvatarInput] = useState('')
  const [saving, setSaving] = useState(false)
  const fileInputRef = useRef()

  useEffect(() => {
    const id = isOwn ? user?.id : parseInt(userId, 10)
    if (!id) return
    api(`/profile/${id}`)
      .then(setProfile)
      .catch(() => navigate('/'))
  }, [userId, user?.id, isOwn, navigate])

  useEffect(() => {
    if (profile) {
      setAbout(profile.about || '')
    }
  }, [profile])

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    if (!file || !file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onload = () => {
      setAvatarInput(reader.result)
    }
    reader.readAsDataURL(file)
  }

  const handleSave = async (e) => {
    e?.preventDefault()
    setSaving(true)
    try {
      const updates = {}
      if (about !== (profile?.about || '')) updates.about = about
      if (avatarInput) updates.avatar_url = avatarInput
      if (Object.keys(updates).length > 0) {
        const updated = await api('/profile/me', {
          method: 'PATCH',
          body: JSON.stringify(updates),
        })
        setProfile(updated)
        setAvatarInput('')
        setEditing(false)
        window.dispatchEvent(new CustomEvent('profile-updated', { detail: updated }))
      } else {
        setEditing(false)
      }
    } catch (err) {
      console.error(err)
    } finally {
      setSaving(false)
    }
  }

  if (!profile) return <div className="profile-loading">Loading...</div>

  return (
    <div className="profile-page">
      <button className="profile-back" onClick={() => navigate(-1)}>← Back</button>
      <div className="profile-card">
        <div className="profile-avatar-wrap">
          {editing && avatarInput ? (
            <img src={avatarInput} alt="Preview" className="profile-avatar" />
          ) : (
            <div
              className="profile-avatar"
              style={profile.avatar_url ? { backgroundImage: `url(${profile.avatar_url})`, backgroundSize: 'cover' } : {}}
            >
              {!profile.avatar_url && (profile.username?.slice(0, 2).toUpperCase() || '?')}
            </div>
          )}
          {isOwn && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />
              <button
                className="avatar-edit-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                Change photo
              </button>
            </>
          )}
        </div>
        <h1>{profile.username}</h1>
        {isOwn && (
          <p className="profile-email">{user?.email}</p>
        )}
        {isOwn ? (
          editing ? (
            <form onSubmit={handleSave} className="profile-edit-form">
              <label>About me</label>
              <textarea
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                placeholder="Tell others about yourself..."
                maxLength={500}
                rows={4}
              />
              <div className="profile-actions">
                <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
                <button type="button" onClick={() => { setEditing(false); setAbout(profile.about || ''); setAvatarInput('') }}>
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <>
              {profile.about && <p className="profile-about">{profile.about}</p>}
              <div className="profile-buttons">
                <button className="edit-profile-btn" onClick={() => setEditing(true)}>
                  Edit Profile
                </button>
                <button className="logout-btn" onClick={() => { logout(); navigate('/login') }}>
                  Log out
                </button>
              </div>
            </>
          )
        ) : (
          profile.about && <p className="profile-about">{profile.about}</p>
        )}
      </div>
    </div>
  )
}
