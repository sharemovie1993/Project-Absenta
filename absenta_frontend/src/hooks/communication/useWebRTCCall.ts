import { useState, useEffect, useRef, useCallback } from 'react';
import toast from 'react-hot-toast';
import { useSocket } from '@/hooks/useSocket';
import { useAuthStore } from '@/store/authStore';

export type CallState = 'IDLE' | 'CALLING' | 'RINGING' | 'CONNECTED' | 'RECONNECTING' | 'ENDED';
export type CallType = 'AUDIO' | 'VIDEO';

export interface CallerInfo {
  callId: string;
  callerId: string;
  callerName: string;
  callerRole: string;
  callerAvatar?: string;
  callType: CallType;
  offer?: any;
  threadId?: string;
}

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' }
];

const CALL_CLAIMED_EVENT = 'absenta:webrtc-call-claimed';
const CALL_ENDED_EVENT = 'absenta:webrtc-call-ended';

// Module-level singleton ringtone state so multiple useWebRTCCall instances
// (e.g., FloatingMessenger + CommunicationCenterPage) never stack or leak ringtones.
let globalRingtoneTimer: ReturnType<typeof setInterval> | null = null;
let globalAudioCtx: AudioContext | null = null;

function stopGlobalRingtone() {
  if (globalRingtoneTimer) {
    clearInterval(globalRingtoneTimer);
    globalRingtoneTimer = null;
  }
  if (globalAudioCtx) {
    globalAudioCtx.close().catch(() => {});
    globalAudioCtx = null;
  }
}

export function useWebRTCCall() {
  const { socket } = useSocket();
  const { user } = useAuthStore();

  const [callState, setCallState] = useState<CallState>('IDLE');
  const [callType, setCallType] = useState<CallType>('AUDIO');
  const [activeCallId, setActiveCallId] = useState<string | null>(null);
  const [targetUser, setTargetUser] = useState<{ id: string; name: string; role?: string; avatar?: string } | null>(null);
  const [incomingCall, setIncomingCall] = useState<CallerInfo | null>(null);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [isVideoDisabled, setIsVideoDisabled] = useState(false);
  const [isRemoteAudioMuted, setIsRemoteAudioMuted] = useState(false);
  const [isRemoteVideoDisabled, setIsRemoteVideoDisabled] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [threadId, setThreadId] = useState<string | undefined>(undefined);
  const [localStreamState, setLocalStreamState] = useState<MediaStream | null>(null);
  const [remoteStreamState, setRemoteStreamState] = useState<MediaStream | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingIceCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const disconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const durationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const callStateRef = useRef<CallState>('IDLE');
  callStateRef.current = callState;
  const activeCallIdRef = useRef<string | null>(null);
  activeCallIdRef.current = activeCallId;
  const targetUserRef = useRef<{ id: string; name: string; role?: string; avatar?: string } | null>(null);
  targetUserRef.current = targetUser;
  const callDurationRef = useRef<number>(0);
  callDurationRef.current = callDuration;
  const threadIdRef = useRef<string | undefined>(undefined);
  threadIdRef.current = threadId;
  const callTypeRef = useRef<CallType>('AUDIO');
  callTypeRef.current = callType;

  // 🔔 Web Audio Ringtone Generator (Singleton, no stacked intervals)
  const stopRingtone = useCallback(() => {
    stopGlobalRingtone();
  }, []);

  const playRingtone = useCallback(() => {
    try {
      // Always stop any previous ringtone first so intervals never stack
      stopGlobalRingtone();

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      globalAudioCtx = new AudioCtx();
      const ctx = globalAudioCtx;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});

      const playBeep = () => {
        if (!globalAudioCtx || globalAudioCtx.state === 'closed') return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, ctx.currentTime); // Standard A4
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.3);
        gain.gain.setValueAtTime(0.1, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.4);
      };

      playBeep();
      globalRingtoneTimer = setInterval(playBeep, 2500);
    } catch {}
  }, []);

  // Cleanup WebRTC Peer Connection & Hardware Tracks
  const cleanupCall = useCallback(() => {
    stopRingtone();
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
    if (disconnectTimerRef.current) {
      clearTimeout(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
    }
    if (ringTimeoutRef.current) {
      clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    pendingIceCandidatesRef.current = [];

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => track.stop());
      localStreamRef.current = null;
    }
    setLocalStreamState(null);

    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach(track => track.stop());
      remoteStreamRef.current = null;
    }
    setRemoteStreamState(null);

    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }

    setCallState('IDLE');
    setActiveCallId(null);
    setTargetUser(null);
    setIncomingCall(null);
    setIsAudioMuted(false);
    setIsVideoDisabled(false);
    setIsRemoteAudioMuted(false);
    setIsRemoteVideoDisabled(false);
    setIsScreenSharing(false);
    setIsMinimized(false);
    setCallDuration(0);
    setThreadId(undefined);
    try {
      (window as any).__ABSENTA_CALL_ACTION_CONSUMED__ = null;
      (window as any).__ABSENTA_PENDING_CALL_ACTION__ = null;
      (window as any).__ABSENTA_AUTO_ACCEPT_CALL_ID__ = null;
    } catch {}
  }, [stopRingtone]);

  const startDurationTimer = useCallback(() => {
    if (!durationTimerRef.current) {
      durationTimerRef.current = setInterval(() => {
        setCallDuration(prev => prev + 1);
      }, 1000);
    }
  }, []);

  const flushPendingIceCandidates = useCallback(async (pc: RTCPeerConnection) => {
    const queued = [...pendingIceCandidatesRef.current];
    pendingIceCandidatesRef.current = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {}
    }
  }, []);

  // Inisiasi RTCPeerConnection baru
  const createPeerConnection = useCallback((targetUserId: string, callId: string) => {
    const pc = new RTCPeerConnection({
      iceServers: ICE_SERVERS,
      iceCandidatePoolSize: 4
    });

    pc.onicecandidate = (event) => {
      if (event.candidate && socket) {
        socket.emit('call:ice_candidate', {
          callId,
          targetUserId,
          candidate: event.candidate
        });
      }
    };

    pc.ontrack = (event) => {
      if (!remoteStreamRef.current) {
        remoteStreamRef.current = new MediaStream();
      }
      const incomingTracks =
        event.streams?.[0]?.getTracks() && event.streams[0].getTracks().length > 0
          ? event.streams[0].getTracks()
          : event.track
            ? [event.track]
            : [];
      incomingTracks.forEach((track) => {
        if (!remoteStreamRef.current?.getTracks().some((t) => t.id === track.id)) {
          remoteStreamRef.current?.addTrack(track);
        }
      });
      // Buat referensi MediaStream baru agar React selalu memperbarui srcObject di ActiveCallOverlay
      setRemoteStreamState(new MediaStream(remoteStreamRef.current.getTracks()));
      setCallState('CONNECTED');
      stopRingtone();
      startDurationTimer();
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        if (disconnectTimerRef.current) {
          clearTimeout(disconnectTimerRef.current);
          disconnectTimerRef.current = null;
        }
        setCallState('CONNECTED');
        stopRingtone();
        startDurationTimer();
      } else if (pc.connectionState === 'disconnected') {
        // Jangan langsung mematikan panggilan saat koneksi berkedip; beri grace period 12 detik
        setCallState('RECONNECTING');
        if (!disconnectTimerRef.current) {
          disconnectTimerRef.current = setTimeout(() => {
            if (pcRef.current && (pcRef.current.connectionState === 'disconnected' || pcRef.current.connectionState === 'failed')) {
              cleanupCall();
            }
          }, 12000);
        }
      } else if (pc.connectionState === 'failed') {
        // Beri kesempatan reconnect singkat sebelum menutup UI panggilan
        setCallState('RECONNECTING');
        if (!disconnectTimerRef.current) {
          disconnectTimerRef.current = setTimeout(() => {
            if (pcRef.current && pcRef.current.connectionState === 'failed') {
              cleanupCall();
            }
          }, 8000);
        }
      }
    };

    pcRef.current = pc;
    return pc;
  }, [socket, cleanupCall, stopRingtone, startDurationTimer]);

  // Helper akuisisi media lokal dengan Graceful Degradation (Mode Dengar/Tonton Saja bila Mic/Kamera tidak tersedia)
  const acquireCallMediaStream = useCallback(async (type: CallType): Promise<{
    stream: MediaStream | null;
    hasAudio: boolean;
    hasVideo: boolean;
    warning?: string;
  }> => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return {
        stream: null,
        hasAudio: false,
        hasVideo: false,
        warning: 'Perangkat tidak mendukung akses mikrofon/kamera — panggilan berjalan dalam mode dengar saja.',
      };
    }

    const richAudio: MediaTrackConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: richAudio,
        video: type === 'VIDEO' ? { width: { ideal: 640 }, height: { ideal: 480 } } : false,
      });
      return {
        stream,
        hasAudio: stream.getAudioTracks().length > 0,
        hasVideo: stream.getVideoTracks().length > 0,
      };
    } catch (firstErr: any) {
      // Fallback 1: constraint sederhana (hindari OverconstrainedError di beberapa perangkat/WebView)
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: type === 'VIDEO' ? true : false,
        });
        return {
          stream,
          hasAudio: stream.getAudioTracks().length > 0,
          hasVideo: stream.getVideoTracks().length > 0,
        };
      } catch (secondErr: any) {
        // Fallback 2 (Video Call): jika kamera tidak ada/sibuk, lanjut dengan audio saja
        if (type === 'VIDEO') {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            return {
              stream: audioOnly,
              hasAudio: audioOnly.getAudioTracks().length > 0,
              hasVideo: false,
              warning: 'Kamera tidak tersedia — panggilan video dilanjutkan dengan suara & menerima video lawan bicara.',
            };
          } catch {}
          // Fallback 3 (Video Call): jika mikrofon tidak ada tapi kamera ada
          try {
            const videoOnly = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
            return {
              stream: videoOnly,
              hasAudio: false,
              hasVideo: videoOnly.getVideoTracks().length > 0,
              warning: 'Mikrofon tidak ditemukan — panggilan dilanjutkan tanpa mikrofon (mode dengar).',
            };
          } catch {}
        }

        // Fallback 4: Mode Dengar/Tonton Saja (Receive-Only) tanpa membatalkan panggilan
        const err = secondErr || firstErr;
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          return {
            stream: null,
            hasAudio: false,
            hasVideo: false,
            warning: 'Izin mikrofon/kamera tidak aktif — panggilan dilanjutkan dalam mode dengar saja.',
          };
        }
        if (err?.name === 'NotReadableError' || err?.name === 'TrackStartError') {
          return {
            stream: null,
            hasAudio: false,
            hasVideo: false,
            warning: 'Mikrofon sedang dipakai aplikasi lain — panggilan dilanjutkan dalam mode dengar saja.',
          };
        }
        return {
          stream: null,
          hasAudio: false,
          hasVideo: false,
          warning: 'Mikrofon tidak ditemukan di perangkat ini — panggilan dilanjutkan dalam mode dengar saja.',
        };
      }
    }
  }, []);

  // 1. Memulai Panggilan Keluar (Outgoing Call)
  const startCall = async (
    target: { id: string; name: string; role?: string; avatar?: string },
    type: CallType = 'AUDIO',
    threadIdParam?: string
  ) => {
    if (!socket || !user) return;
    cleanupCall();

    try {
      const callId = `call_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      setActiveCallId(callId);
      setTargetUser(target);
      setCallType(type);
      setThreadId(threadIdParam);
      setCallState('CALLING');

      // Ambil Media Stream lokal dengan Graceful Fallback (tetap bisa lanjut Mode Dengar/Tonton Saja)
      const media = await acquireCallMediaStream(type);
      localStreamRef.current = media.stream;
      setLocalStreamState(media.stream);
      if (!media.hasAudio) setIsAudioMuted(true);
      if (type === 'VIDEO' && !media.hasVideo) setIsVideoDisabled(true);
      if (media.warning) {
        toast(media.warning, { icon: '🎧', duration: 4500 });
      }

      const pc = createPeerConnection(target.id, callId);
      if (media.stream) {
        media.stream.getTracks().forEach(track => pc.addTrack(track, media.stream!));
      }
      // Pastikan SDP tetap menerima audio/video lawan bicara meskipun perangkat ini tidak punya mic/kamera
      if (!media.hasAudio) {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      }
      if (type === 'VIDEO' && !media.hasVideo) {
        pc.addTransceiver('video', { direction: 'recvonly' });
      }

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      socket.emit('call:initiate', {
        callId,
        targetUserId: target.id,
        threadId: threadIdParam,
        callType: type,
        offer,
        callerName: user.full_name,
        callerRole: user.role?.name || 'GTK',
        callerAvatar: user.avatar_url
      });

      playRingtone();

      // Auto-timeout 45 detik jika panggilan tidak dijawab (selaras dengan TTL Redis & IncomingCallActivity)
      if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = setTimeout(() => {
        if (callStateRef.current === 'CALLING' && activeCallIdRef.current === callId) {
          socket.emit('call:ended', {
            callId,
            targetUserId: target.id,
            durationSeconds: 0,
            threadId: threadIdParam,
            callType: type,
          });
          toast('Panggilan tidak terjawab.', { icon: '📵' });
          cleanupCall();
        }
      }, 45_000);
    } catch (err: any) {
      toast.error('Gagal memulai panggilan: ' + (err?.message || 'Koneksi bermasalah'));
      cleanupCall();
    }
  };

  // 2. Menerima Panggilan Masuk (Answer Incoming Call)
  const acceptCall = async (overrideCall?: CallerInfo) => {
    // Abaikan SyntheticEvent/MouseEvent bila acceptCall dipasang langsung ke onClick={acceptCall}
    const validOverride =
      overrideCall &&
      typeof overrideCall === 'object' &&
      'callId' in overrideCall &&
      'callerId' in overrideCall &&
      Boolean(overrideCall.callId)
        ? overrideCall
        : undefined;
    const callToAccept = validOverride || incomingCall;
    if (!callToAccept || !socket || !user) return;
    stopRingtone();
    window.dispatchEvent(new CustomEvent(CALL_CLAIMED_EVENT, { detail: { callId: callToAccept.callId } }));

    try {
      const callId = callToAccept.callId;
      setActiveCallId(callId);
      setTargetUser({
        id: callToAccept.callerId,
        name: callToAccept.callerName,
        role: callToAccept.callerRole,
        avatar: callToAccept.callerAvatar
      });
      setCallType(callToAccept.callType);
      setThreadId(callToAccept.threadId);
      setCallState('CONNECTED');

      const media = await acquireCallMediaStream(callToAccept.callType);
      localStreamRef.current = media.stream;
      setLocalStreamState(media.stream);
      if (!media.hasAudio) setIsAudioMuted(true);
      if (callToAccept.callType === 'VIDEO' && !media.hasVideo) setIsVideoDisabled(true);
      if (media.warning) {
        toast(media.warning, { icon: '🎧', duration: 4500 });
      }

      const pc = createPeerConnection(callToAccept.callerId, callId);
      if (media.stream) {
        media.stream.getTracks().forEach(track => pc.addTrack(track, media.stream!));
      }

      if (callToAccept.offer) {
        await pc.setRemoteDescription(new RTCSessionDescription(callToAccept.offer));
        await flushPendingIceCandidates(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        socket.emit('call:accepted', {
          callId,
          targetUserId: callToAccept.callerId,
          answer
        });

        // Sinkronkan status awal kamera/mic (mis. perangkat tanpa mic/kamera -> mode dengar saja)
        if (!media.hasAudio || (callToAccept.callType === 'VIDEO' && !media.hasVideo)) {
          socket.emit('call:media_state', {
            callId,
            targetUserId: callToAccept.callerId,
            isAudioMuted: !media.hasAudio,
            isVideoDisabled: callToAccept.callType === 'VIDEO' && !media.hasVideo,
          });
        }
      }

      startDurationTimer();
      setIncomingCall(null);
    } catch (err: any) {
      toast.error('Gagal menerima panggilan: ' + (err?.message || 'Koneksi bermasalah'));
      cleanupCall();
    }
  };

  // 3. Menolak Panggilan Masuk (Reject Call)
  const rejectCall = (reason: string = 'Panggilan ditolak') => {
    if (!incomingCall || !socket) return;
    window.dispatchEvent(new CustomEvent(CALL_CLAIMED_EVENT, { detail: { callId: incomingCall.callId } }));
    socket.emit('call:rejected', {
      callId: incomingCall.callId,
      targetUserId: incomingCall.callerId,
      reason
    });
    cleanupCall();
  };

  // 4. Mengakhiri Panggilan Aktif (End Call) — selalu sinkron ke lawan bicara & seluruh instance lokal
  const endCall = useCallback(() => {
    const cid = activeCallIdRef.current || activeCallId;
    const peer = targetUserRef.current || targetUser;
    if (peer?.id && socket) {
      socket.emit('call:ended', {
        callId: cid || '',
        targetUserId: peer.id,
        durationSeconds: callDurationRef.current,
        threadId: threadIdRef.current,
        callType: callTypeRef.current
      });
    }
    window.dispatchEvent(new CustomEvent(CALL_ENDED_EVENT, { detail: { callId: cid || '' } }));
    cleanupCall();
  }, [activeCallId, targetUser, socket, cleanupCall]);

  // 5. Toggle Mute Audio (sinkron ke lawan bicara)
  const toggleMuteAudio = () => {
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        const nextMuted = !audioTrack.enabled;
        setIsAudioMuted(nextMuted);
        const peer = targetUserRef.current;
        if (peer?.id && socket) {
          socket.emit('call:media_state', {
            callId: activeCallIdRef.current || '',
            targetUserId: peer.id,
            isAudioMuted: nextMuted,
            isVideoDisabled,
          });
        }
      }
    }
  };

  // 6. Toggle Camera Video (sinkron ke lawan bicara agar layar lawan tidak freeze di frame terakhir)
  const toggleDisableVideo = () => {
    if (localStreamRef.current) {
      const videoTrack = localStreamRef.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        const nextDisabled = !videoTrack.enabled;
        setIsVideoDisabled(nextDisabled);
        const peer = targetUserRef.current;
        if (peer?.id && socket) {
          socket.emit('call:media_state', {
            callId: activeCallIdRef.current || '',
            targetUserId: peer.id,
            isAudioMuted,
            isVideoDisabled: nextDisabled,
          });
        }
      }
    }
  };

  // 7. Toggle Screen Sharing (Bagi Layar)
  const toggleScreenShare = async () => {
    if (!pcRef.current || callType !== 'VIDEO') return;

    try {
      if (isScreenSharing) {
        // Balik ke Camera Stream & hentikan track layar lama agar indikator sharing mati bersih
        const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
        const camTrack = camStream.getVideoTracks()[0];
        const sender = pcRef.current.getSenders().find(s => s.track?.kind === 'video');
        if (sender && camTrack) {
          const prevTrack = sender.track;
          await sender.replaceTrack(camTrack);
          prevTrack?.stop();
        }
        setIsScreenSharing(false);
      } else {
        // Mulai Screen Share
        const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        const screenTrack = screenStream.getVideoTracks()[0];
        const sender = pcRef.current.getSenders().find(s => s.track?.kind === 'video');
        if (sender && screenTrack) {
          const prevTrack = sender.track;
          await sender.replaceTrack(screenTrack);
          prevTrack?.stop();
          screenTrack.onended = () => toggleScreenShare();
        }
        setIsScreenSharing(true);
      }
    } catch (err: any) {
      console.warn('Screen sharing cancelled or failed:', err.message);
    }
  };

  // ── Socket WebRTC Event Listeners ──────────────────────────────────────────
  useEffect(() => {
    if (!socket) return;

    // A. Panggilan Masuk (Incoming Call)
    const handleIncoming = (data: CallerInfo & { autoAccept?: boolean }) => {
      // Jika sedang dalam panggilan aktif lain, balas sibuk otomatis
      if (callStateRef.current !== 'IDLE' && activeCallIdRef.current && activeCallIdRef.current !== data.callId) {
        socket.emit('call:rejected', {
          callId: data.callId,
          targetUserId: data.callerId,
          reason: 'Sedang dalam panggilan lain',
        });
        return;
      }
      if (data?.autoAccept) {
        // Langsung angkat tanpa menunggu siklus state React (hindari race condition)
        void acceptCallRef.current(data);
        return;
      }
      setIncomingCall(data);
      playRingtone();
    };

    // B. Panggilan Diterima Lawan Bicara (Call Accepted by Remote)
    const handleAccepted = async (data: { callId: string; answer: any }) => {
      stopRingtone();
      if (ringTimeoutRef.current) {
        clearTimeout(ringTimeoutRef.current);
        ringTimeoutRef.current = null;
      }
      setCallState('CONNECTED');
      startDurationTimer();
      if (pcRef.current && data.answer) {
        try {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.answer));
          await flushPendingIceCandidates(pcRef.current);
        } catch (err) {
          console.warn('[WebRTC] setRemoteDescription error:', err);
        }
      }
      // Sinkronkan status awal kamera/mic penelepon (bila penelepon dalam mode dengar saja / tanpa kamera)
      const peer = targetUserRef.current;
      if (peer?.id && (!localStreamRef.current?.getAudioTracks().length || (callTypeRef.current === 'VIDEO' && !localStreamRef.current?.getVideoTracks().length))) {
        socket.emit('call:media_state', {
          callId: data.callId || activeCallIdRef.current || '',
          targetUserId: peer.id,
          isAudioMuted: !localStreamRef.current?.getAudioTracks().length,
          isVideoDisabled: callTypeRef.current === 'VIDEO' && !localStreamRef.current?.getVideoTracks().length,
        });
      }
    };

    // C. Panggilan Ditolak Lawan Bicara
    const handleRejected = (data: { reason: string }) => {
      toast(`Panggilan tidak terjawab: ${data.reason || 'Ditolak'}`, { icon: '📵' });
      cleanupCall();
    };

    // D. ICE Candidate dari Lawan Bicara (Buffer bila remoteDescription belum terpasang, maks 100 kandidat)
    const handleIceCandidate = async (data: { candidate: any }) => {
      if (!data.candidate) return;
      if (pcRef.current && pcRef.current.remoteDescription) {
        try {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(data.candidate));
        } catch {}
      } else if (pendingIceCandidatesRef.current.length < 100) {
        pendingIceCandidatesRef.current.push(data.candidate);
      }
    };

    // E. Panggilan Selesai dari Lawan Bicara (atau tab lain milik sendiri)
    const handleEnded = (data?: { callId?: string }) => {
      window.dispatchEvent(new CustomEvent(CALL_ENDED_EVENT, { detail: { callId: data?.callId || '' } }));
      cleanupCall();
    };

    // F. Sinkronisasi status kamera/mikrofon lawan bicara
    const handleMediaState = (data: { isAudioMuted?: boolean; isVideoDisabled?: boolean }) => {
      if (typeof data?.isAudioMuted === 'boolean') setIsRemoteAudioMuted(data.isAudioMuted);
      if (typeof data?.isVideoDisabled === 'boolean') setIsRemoteVideoDisabled(data.isVideoDisabled);
    };

    socket.on('call:incoming', handleIncoming);
    socket.on('call:accepted', handleAccepted);
    socket.on('call:rejected', handleRejected);
    socket.on('call:ice_candidate', handleIceCandidate);
    socket.on('call:ended', handleEnded);
    socket.on('call:media_state', handleMediaState);

    return () => {
      socket.off('call:incoming', handleIncoming);
      socket.off('call:accepted', handleAccepted);
      socket.off('call:rejected', handleRejected);
      socket.off('call:ice_candidate', handleIceCandidate);
      socket.off('call:ended', handleEnded);
      socket.off('call:media_state', handleMediaState);
    };
  }, [socket, playRingtone, stopRingtone, cleanupCall, startDurationTimer, flushPendingIceCandidates]);

  // ── Native Android Full-Screen Incoming Call Bridge (Angkat / Tolak dari lockscreen) ──
  const incomingCallRef = useRef<CallerInfo | null>(null);
  incomingCallRef.current = incomingCall;
  const acceptCallRef = useRef<(overrideCall?: CallerInfo) => Promise<void>>(acceptCall);
  acceptCallRef.current = acceptCall;

  useEffect(() => {
    if (!socket) return;

    const processNativeAction = (detail?: {
      action?: string;
      callId?: string;
      callerId?: string;
      callerName?: string;
      callerRole?: string;
      callType?: string;
      threadId?: string;
    }) => {
      if (!detail?.action) return;
      const actionKey = `${detail.action}:${detail.callId || 'default'}`;
      if ((window as any).__ABSENTA_CALL_ACTION_CONSUMED__ === actionKey) {
        return;
      }
      (window as any).__ABSENTA_CALL_ACTION_CONSUMED__ = actionKey;
      (window as any).__ABSENTA_PENDING_CALL_ACTION__ = null;

      if (detail.action === 'accept') {
        const currentIncoming = incomingCallRef.current;
        if (currentIncoming && (!detail.callId || currentIncoming.callId === detail.callId)) {
          // Langsung angkat panggilan yang sudah ada di state (tidak menunggu useEffect berubah)
          void acceptCallRef.current(currentIncoming);
          return;
        }

        // Tampilkan layar ActiveCallOverlay segera ("Menghubungkan...") sambil mengklaim offer dari server
        if (detail.callerId) {
          setActiveCallId(detail.callId || null);
          setTargetUser({
            id: detail.callerId,
            name: detail.callerName || 'Penelepon Absenta',
            role: detail.callerRole || 'GTK',
          });
          setCallType(detail.callType === 'VIDEO' ? 'VIDEO' : 'AUDIO');
          setThreadId(detail.threadId || undefined);
          setCallState('CALLING');
        }

        const emitClaim = () => {
          socket.emit('call:claim_pending', { callId: detail.callId, autoAccept: true });
        };

        if (socket.connected) {
          emitClaim();
        } else {
          socket.once('connect', emitClaim);
        }
      } else if (detail.action === 'reject') {
        const emitReject = () => {
          if (detail.callId && detail.callerId) {
            socket.emit('call:rejected', {
              callId: detail.callId,
              targetUserId: detail.callerId,
              reason: 'Panggilan ditolak',
            });
          }
        };
        if (socket.connected) {
          emitReject();
        } else {
          socket.once('connect', emitReject);
        }
        cleanupCall();
      }
    };

    const pending = (window as any).__ABSENTA_PENDING_CALL_ACTION__;
    if (pending) {
      processNativeAction(pending);
    }

    const onNativeCallAction = (ev: Event) => {
      const ce = ev as CustomEvent<{
        action?: string;
        callId?: string;
        callerId?: string;
        callerName?: string;
        callerRole?: string;
        callType?: string;
        threadId?: string;
      }>;
      processNativeAction(ce.detail);
    };

    window.addEventListener('absenta:native-call-action', onNativeCallAction);
    return () => window.removeEventListener('absenta:native-call-action', onNativeCallAction);
  }, [socket, cleanupCall]);

  // Auto-accept panggilan begitu offer dari call:claim_pending diterima
  useEffect(() => {
    const autoAcceptId = (window as any).__ABSENTA_AUTO_ACCEPT_CALL_ID__;
    if (incomingCall && autoAcceptId && incomingCall.callId === autoAcceptId) {
      (window as any).__ABSENTA_AUTO_ACCEPT_CALL_ID__ = null;
      void acceptCallRef.current();
    }
  }, [incomingCall]);

  // Dismiss duplicate incoming call modal if another mounted useWebRTCCall instance accepted/rejected it
  useEffect(() => {
    const handleCallClaimed = (event: Event) => {
      const customEvent = event as CustomEvent<{ callId?: string }>;
      const claimedCallId = customEvent.detail?.callId;
      if (!claimedCallId) return;
      setIncomingCall((prev) => (prev?.callId === claimedCallId ? null : prev));
      stopRingtone();
    };
    const handleLocalCallEnded = () => {
      cleanupCall();
    };
    window.addEventListener(CALL_CLAIMED_EVENT, handleCallClaimed);
    window.addEventListener(CALL_ENDED_EVENT, handleLocalCallEnded);
    return () => {
      window.removeEventListener(CALL_CLAIMED_EVENT, handleCallClaimed);
      window.removeEventListener(CALL_ENDED_EVENT, handleLocalCallEnded);
    };
  }, [stopRingtone, cleanupCall]);

  // Jika pengguna menutup/refresh tab saat panggilan aktif, beri tahu lawan bicara agar tidak stale
  useEffect(() => {
    const handleBeforeUnload = () => {
      const peer = targetUserRef.current;
      const cid = activeCallIdRef.current;
      if (peer?.id && socket) {
        socket.emit('call:ended', {
          callId: cid || '',
          targetUserId: peer.id,
          durationSeconds: callDurationRef.current,
          threadId: threadIdRef.current,
          callType: callTypeRef.current,
        });
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [socket]);

  // Stop ringtone on unmount so unmounting CommunicationCenterPage never leaks audio
  useEffect(() => {
    return () => {
      stopRingtone();
    };
  }, [stopRingtone]);

  return {
    callState,
    callType,
    activeCallId,
    targetUser,
    incomingCall,
    isAudioMuted,
    isVideoDisabled,
    isRemoteAudioMuted,
    isRemoteVideoDisabled,
    isScreenSharing,
    isMinimized,
    callDuration,
    localStream: localStreamState,
    remoteStream: remoteStreamState,
    startCall,
    acceptCall,
    rejectCall,
    endCall,
    toggleMuteAudio,
    toggleDisableVideo,
    toggleScreenShare,
    setIsMinimized
  };
}
