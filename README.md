# Vortex — Messaging Platform

A Discord-inspired dark-themed messaging platform with real-time messaging, voice/video calls, profiles, and more.

## Features

- **Auth** — Email + username + password. Usernames are unique globally.
- **Profile** — Avatar photo, about/bio. Edit your profile from the sidebar.
- **Friends** — Search users by username, send friend requests. Message only friends.
- **Direct Messages** — Real-time 1:1 chat. Messages persist (WhatsApp-style) until you delete them.
- **Delete Messages** — Right-click or click ✕ on your own messages to delete.
- **Servers** — Create servers, invite via code. Group chat in real time.
- **Voice & Video Calls** — 1:1 and group calls (WebRTC). Call buttons in chat header.
- **Responsive** — Phone, tablet, laptop, desktop, TV.

## Running

**Terminal 1 — Backend:**
```bash
npm run server
```

**Terminal 2 — Frontend:**
```bash
npm run dev
```

Open http://localhost:5173 (or the port shown).

## Usage

- **Profile** — Click your avatar in the sidebar.
- **Add friends** — DMs → Add Friend → search by username → Send Request.
- **Message** — Click a friend. Messages are saved permanently.
- **Delete message** — Right-click or click ✕ on your message.
- **Call** — Voice 📞 or Video 📹 button in chat header.
- **Servers** — Create/join servers. Share invite code with friends.
