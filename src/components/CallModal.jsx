import { useState, useEffect, useRef } from 'react'
import { useSocket } from '../context/SocketContext'

const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }]

export default function CallModal({ mode, target, onClose, localUsername, isIncoming, caller, pendingOffer }) {
  const socket = useSocket()
  const [status, setStatus] = useState(isIncoming ? 'incoming' : 'calling')
  const [remoteStreams, setRemoteStreams] = useState([])
  const localVideoRef = useRef()
  const peerConnections = useRef({})
  const localStreamRef = useRef()
  const pendingOfferRef = useRef(null)

  useEffect(() => {
    if (isIncoming && pendingOffer && caller) {
      pendingOfferRef.current = { from: caller, payload: pendingOffer }
    }
  }, [isIncoming, pendingOffer, caller])

  const isVideo = mode === 'video'
  const isDM = typeof target === 'number'

  useEffect(() => {
    if (!socket) return

    const handleSignal = async ({ from, type: sigType, payload }) => {
      const peerId = from.userId

      if (sigType === 'offer') {
        if (isIncoming) {
          pendingOfferRef.current = { from, payload }
          return
        }
        if (pendingOfferRef.current) return
        const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
        peerConnections.current[peerId] = pc
        localStreamRef.current?.getTracks().forEach((t) => pc.addTrack(t, localStreamRef.current))
        pc.ontrack = (e) => {
          setRemoteStreams((prev) => prev.filter((r) => r.userId !== peerId).concat([{ userId: peerId, username: from.username, stream: e.streams[0] }]))
        }
        pc.onicecandidate = (e) => {
          if (e.candidate) socket.emit('call_signal', { to: isDM ? target : { serverId: target?.serverId }, type: 'ice', payload: { candidate: e.candidate } })
        }
        await pc.setRemoteDescription(new RTCSessionDescription(payload))
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        socket.emit('call_signal', { to: isDM ? peerId : { serverId: target?.serverId }, type: 'answer', payload: { answer } })
        setStatus('in-call')
      } else if (sigType === 'answer') {
        const pc = peerConnections.current[peerId]
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.answer))
          setStatus('in-call')
        }
      } else if (sigType === 'ice') {
        const pc = peerConnections.current[peerId] || Object.values(peerConnections.current)[0]
        if (pc && payload?.candidate) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(payload.candidate))
          } catch (_) {}
        }
      }
    }

    socket.on('call_signal', handleSignal)
    return () => socket.off('call_signal', handleSignal)
  }, [socket, target, isDM, isIncoming])

  useEffect(() => {
    if (isIncoming) return

    const getStreamAndCall = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: isVideo, audio: true })
        localStreamRef.current = stream
        if (localVideoRef.current) localVideoRef.current.srcObject = stream
      } catch (err) {
        setStatus('error')
        return
      }
      if (isDM && socket) {
        const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
        peerConnections.current[target] = pc
        localStreamRef.current?.getTracks().forEach((t) => pc.addTrack(t, localStreamRef.current))
        pc.ontrack = (e) => {
          setRemoteStreams([{ userId: target, username: 'Friend', stream: e.streams[0] }])
        }
        pc.onicecandidate = (e) => {
          if (e.candidate) socket.emit('call_signal', { to: target, type: 'ice', payload: { candidate: e.candidate } })
        }
        const offer = await pc.createOffer()
        await pc.setLocalDescription(offer)
        socket.emit('call_signal', { to: target, type: 'offer', payload: offer })
        setStatus('ringing')
      }
    }

    getStreamAndCall()
    return () => {
      localStreamRef.current?.getTracks().forEach((t) => t.stop())
      Object.values(peerConnections.current).forEach((pc) => pc.close())
    }
  }, [])

  const acceptCall = async () => {
    const offerData = pendingOfferRef.current
    if (!offerData || !socket) return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: isVideo, audio: true })
      localStreamRef.current = stream
      if (localVideoRef.current) localVideoRef.current.srcObject = stream
    } catch (err) {
      setStatus('error')
      return
    }
    const { from, payload } = offerData
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
    peerConnections.current[from.userId] = pc
    localStreamRef.current?.getTracks().forEach((t) => pc.addTrack(t, localStreamRef.current))
    pc.ontrack = (e) => {
      setRemoteStreams([{ userId: from.userId, username: from.username, stream: e.streams[0] }])
    }
    pc.onicecandidate = (e) => {
      if (e.candidate) socket.emit('call_signal', { to: from.userId, type: 'ice', payload: { candidate: e.candidate } })
    }
    await pc.setRemoteDescription(new RTCSessionDescription(payload))
    const answer = await pc.createAnswer()
    await pc.setLocalDescription(answer)
    socket.emit('call_signal', { to: from.userId, type: 'answer', payload: { answer } })
    setStatus('in-call')
    pendingOfferRef.current = null
  }

  const hangUp = () => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop())
    Object.values(peerConnections.current).forEach((pc) => pc.close())
    if (!isDM && target?.serverId && socket) socket.emit('call_leave_room', { serverId: target.serverId })
    onClose()
  }

  return (
    <div className="call-modal-overlay">
      <div className="call-modal">
        <div className="call-videos">
          <div className="call-local-video">
            <video ref={localVideoRef} autoPlay muted playsInline />
            <span className="call-label">You</span>
          </div>
          {remoteStreams.map((r) => (
            <div key={r.userId} className="call-remote-video">
              <video autoPlay playsInline ref={(el) => el && (el.srcObject = r.stream)} />
              <span className="call-label">{r.username}</span>
            </div>
          ))}
        </div>
        <div className="call-status">{status}</div>
        {isIncoming && status === 'incoming' ? (
          <div className="call-actions">
            <button className="call-accept" onClick={acceptCall}>Accept</button>
            <button className="call-hangup" onClick={hangUp}>Decline</button>
          </div>
        ) : (
          <button className="call-hangup" onClick={hangUp}>End Call</button>
        )}
      </div>
    </div>
  )
}
