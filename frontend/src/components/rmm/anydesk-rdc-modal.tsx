import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Maximize2,
  Minimize2,
  MessageSquare,
  Monitor,
  MousePointer2,
  PhoneOff,
  Send,
  ShieldCheck,
  Wifi,
  X,
} from 'lucide-react';
import { getSocket } from '../../lib/socket';
import { cn } from '../../lib/utils';

export function formatDeskId(rawId?: string): string {
  const digits = String(rawId || '').replace(/\D/g, '').slice(0, 9);
  if (!digits) return String(rawId || '');
  return digits.replace(/(\d{3})(?=\d)/g, '$1 ');
}

export function normalizeDeskId(rawId?: string): string {
  return String(rawId || '').replace(/[^a-zA-Z0-9_-]/g, '');
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

interface ChatMessage {
  sender: string;
  role: string;
  text: string;
  sentAt: string;
}

interface PointerDot {
  x: number;
  y: number;
  type: 'move' | 'click';
  label?: string;
  ts: number;
}

export interface AnyDeskRdcProps {
  sessionId: string;
  role: 'tech' | 'host';
  localName: string;
  remoteLabel?: string;
  deviceId?: string;
  onClose: () => void;
}

export function AnyDeskRdcModal({
  sessionId,
  role,
  localName,
  remoteLabel,
  deviceId,
  onClose,
}: AnyDeskRdcProps) {
  const cleanId = normalizeDeskId(sessionId);
  const formattedId = formatDeskId(cleanId);

  const [statusText, setStatusText] = useState(
    role === 'tech'
      ? 'Waiting for user to accept remote session...'
      : 'Click Share Screen to allow live view',
  );
  const [connState, setConnState] = useState<
    'waiting' | 'connecting' | 'webrtc' | 'relay' | 'ended'
  >('waiting');
  const [relayFrame, setRelayFrame] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fitMode, setFitMode] = useState<'fit' | 'actual'>('fit');
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pointerMode, setPointerMode] = useState(true);
  const [pointerDot, setPointerDot] = useState<PointerDot | null>(null);
  const [peerName, setPeerName] = useState(
    remoteLabel || (role === 'tech' ? 'Remote PC' : 'IT Support'),
  );
  const [hasRemoteStream, setHasRemoteStream] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const relayTimerRef = useRef<number | null>(null);
  const webrtcConnectedRef = useRef(false);
  const endedRef = useRef(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const stopEverything = useCallback(
    (notifyPeer = true, reason = 'Session closed') => {
      if (endedRef.current) return;
      endedRef.current = true;

      if (relayTimerRef.current) {
        window.clearInterval(relayTimerRef.current);
        relayTimerRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (pcRef.current) {
        try {
          pcRef.current.close();
        } catch {
          // ignore
        }
        pcRef.current = null;
      }
      if (notifyPeer) {
        getSocket().emit('rdc:end', {
          sessionId: cleanId,
          by: role,
          reason,
        });
      }
    },
    [cleanId, role],
  );

  const handleDisconnect = useCallback(() => {
    stopEverything(true, `${localName} ended the remote session`);
    onClose();
  }, [localName, onClose, stopEverything]);

  const startRelayFrames = useCallback(() => {
    if (role !== 'host' || relayTimerRef.current) return;
    const s = getSocket();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    relayTimerRef.current = window.setInterval(() => {
      if (webrtcConnectedRef.current || endedRef.current) return;
      const vid = videoRef.current;
      if (!vid || vid.readyState < 2 || !ctx) return;

      const maxW = 1024;
      const scale = vid.videoWidth > maxW ? maxW / vid.videoWidth : 1;
      const w = Math.max(320, Math.round(vid.videoWidth * scale));
      const h = Math.max(180, Math.round(vid.videoHeight * scale));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      ctx.drawImage(vid, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.52);
      if (dataUrl.length < 220_000) {
        s.emit('rdc:frame', { sessionId: cleanId, imageDataUrl: dataUrl });
      }
    }, 550);
  }, [cleanId, role]);

  const createPeer = useCallback(() => {
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // ignore
      }
    }
    const s = getSocket();
    const pc = new RTCPeerConnection(RTC_CONFIG);

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        s.emit('rdc:ice', { sessionId: cleanId, candidate: ev.candidate });
      }
    };

    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'connected') {
        webrtcConnectedRef.current = true;
        setConnState('webrtc');
        setStatusText('Connected • Live WebRTC Stream');
        if (relayTimerRef.current) {
          window.clearInterval(relayTimerRef.current);
          relayTimerRef.current = null;
        }
      } else if (st === 'failed' || st === 'disconnected') {
        webrtcConnectedRef.current = false;
        if (role === 'host' && streamRef.current) {
          setConnState('relay');
          setStatusText('Fallback Relay Stream Active (Firewall Traversal)');
          startRelayFrames();
        }
      }
    };

    if (role === 'tech') {
      pc.ontrack = (ev) => {
        const [remoteStream] = ev.streams;
        if (videoRef.current && remoteStream) {
          videoRef.current.srcObject = remoteStream;
          void videoRef.current.play().catch(() => {});
          setHasRemoteStream(true);
          setConnState('webrtc');
          setStatusText('Connected • Live Screen Stream');
        }
      };
    }

    pcRef.current = pc;
    return pc;
  }, [cleanId, role, startRelayFrames]);

  const startHostScreenShare = useCallback(async () => {
    if (role !== 'host') return;
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setStatusText('Screen sharing is not supported in this browser.');
      setConnState('ended');
      return;
    }

    try {
      setStatusText('Select the screen or window to share...');
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 1440 },
          height: { ideal: 900 },
          frameRate: { ideal: 15, max: 24 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        void videoRef.current.play().catch(() => {});
      }

      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          handleDisconnect();
        };
      }

      const s = getSocket();
      s.emit('rdc:accept', { sessionId: cleanId, hostName: localName, deviceId });
      setConnState('connecting');
      setStatusText('Connecting live stream to IT Support...');

      const pc = createPeer();
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      s.emit('rdc:offer', { sessionId: cleanId, sdp: offer });

      // Start relay fallback if WebRTC P2P hasn't connected within 4 seconds (corporate NAT)
      window.setTimeout(() => {
        if (!webrtcConnectedRef.current && !endedRef.current && streamRef.current) {
          setConnState('relay');
          setStatusText('Connected • Live Relay Stream');
          startRelayFrames();
        }
      }, 4000);
    } catch (err: any) {
      const s = getSocket();
      s.emit('rdc:decline', {
        sessionId: cleanId,
        reason: err?.name === 'NotAllowedError' ? 'User cancelled screen sharing' : err?.message,
      });
      setStatusText('Screen sharing cancelled.');
      onClose();
    }
  }, [cleanId, createPeer, deviceId, handleDisconnect, localName, onClose, role, startRelayFrames]);

  useEffect(() => {
    endedRef.current = false;
    const s = getSocket();
    if (!s.connected) {
      s.connect();
    }

    s.emit('rdc:join', {
      sessionId: cleanId,
      role,
      name: localName,
      deviceId,
    });

    const onPeerJoined = async (data: any) => {
      if (data?.sessionId !== cleanId) return;
      if (data?.name) setPeerName(data.name);

      if (role === 'host' && streamRef.current) {
        // Re-offer stream if tech joined slightly after host started sharing
        const pc = createPeer();
        streamRef.current.getTracks().forEach((t) => pc.addTrack(t, streamRef.current!));
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        s.emit('rdc:offer', { sessionId: cleanId, sdp: offer });
      }
    };

    const onAccepted = (data: any) => {
      if (data?.sessionId !== cleanId) return;
      if (data?.hostName) setPeerName(data.hostName);
      setConnState('connecting');
      setStatusText('User accepted — establishing live video stream...');
    };

    const onDeclined = (data: any) => {
      if (data?.sessionId !== cleanId) return;
      setConnState('ended');
      setStatusText(data?.reason || 'User declined the remote session.');
    };

    const onOffer = async (data: any) => {
      if (data?.sessionId !== cleanId || role !== 'tech') return;
      try {
        const pc = createPeer();
        await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        s.emit('rdc:answer', { sessionId: cleanId, sdp: answer });
      } catch {
        // rely on relay frames
      }
    };

    const onAnswer = async (data: any) => {
      if (data?.sessionId !== cleanId || role !== 'host' || !pcRef.current) return;
      try {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.sdp));
      } catch {
        // ignore
      }
    };

    const onIce = async (data: any) => {
      if (data?.sessionId !== cleanId || !pcRef.current || !data.candidate) return;
      try {
        await pcRef.current.addIceCandidate(new RTCIceCandidate(data.candidate));
      } catch {
        // ignore
      }
    };

    const onFrame = (data: any) => {
      if (data?.sessionId !== cleanId || role !== 'tech') return;
      if (!webrtcConnectedRef.current) {
        setRelayFrame(data.imageDataUrl);
        setConnState('relay');
        setStatusText('Connected • Live Relay Stream');
      }
    };

    const onPointer = (data: any) => {
      if (data?.sessionId !== cleanId) return;
      if (data.type === 'clear') {
        setPointerDot(null);
        return;
      }
      setPointerDot({
        x: Number(data.x || 0),
        y: Number(data.y || 0),
        type: data.type === 'click' ? 'click' : 'move',
        label: data.label,
        ts: Date.now(),
      });
    };

    const onChat = (msg: ChatMessage & { sessionId?: string }) => {
      if (msg?.sessionId && msg.sessionId !== cleanId) return;
      setMessages((prev) => [...prev, msg]);
      setChatOpen(true);
    };

    const onEnded = (data: any) => {
      if (data?.sessionId !== cleanId) return;
      stopEverything(false);
      setConnState('ended');
      setStatusText(data?.reason || 'Remote session ended.');
    };

    s.on('rdc:peer-joined', onPeerJoined);
    s.on('rdc:accepted', onAccepted);
    s.on('rdc:declined', onDeclined);
    s.on('rdc:offer', onOffer);
    s.on('rdc:answer', onAnswer);
    s.on('rdc:ice', onIce);
    s.on('rdc:frame', onFrame);
    s.on('rdc:pointer', onPointer);
    s.on('rdc:chat', onChat);
    s.on('rdc:ended', onEnded);

    if (role === 'host') {
      void startHostScreenShare();
    }

    return () => {
      s.off('rdc:peer-joined', onPeerJoined);
      s.off('rdc:accepted', onAccepted);
      s.off('rdc:declined', onDeclined);
      s.off('rdc:offer', onOffer);
      s.off('rdc:answer', onAnswer);
      s.off('rdc:ice', onIce);
      s.off('rdc:frame', onFrame);
      s.off('rdc:pointer', onPointer);
      s.off('rdc:chat', onChat);
      s.off('rdc:ended', onEnded);
      stopEverything(false);
    };
  }, [cleanId, createPeer, deviceId, localName, role, startHostScreenShare, stopEverything]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleStageMouse = (
    e: React.MouseEvent<HTMLDivElement>,
    type: 'move' | 'click',
  ) => {
    if (role !== 'tech' || !pointerMode) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const s = getSocket();
    s.emit('rdc:pointer', { sessionId: cleanId, x, y, type, label: localName });
    if (type === 'click') {
      s.emit('rdc:control', { sessionId: cleanId, type: 'click', x, y });
    }
    setPointerDot({ x, y, type, label: localName, ts: Date.now() });
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    getSocket().emit('rdc:chat', {
      sessionId: cleanId,
      sender: localName,
      role,
      text,
    });
    setChatInput('');
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleCopyId = () => {
    navigator.clipboard.writeText(formattedId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  // Compact Floating Control Bar for the Employee / Host while sharing screen
  if (role === 'host') {
    return (
      <>
        <video ref={videoRef} muted playsInline className="hidden" />
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[120] w-[94vw] max-w-xl bg-slate-950/95 border border-rose-500/50 text-white rounded-2xl shadow-2xl p-3 backdrop-blur-md">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">
                  Live Remote Support Active • Desk ID {formattedId}
                </p>
                <p className="text-[10px] text-slate-300 truncate">{statusText}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setChatOpen((v) => !v)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-1"
              >
                <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
                Chat {messages.length > 0 ? `(${messages.length})` : ''}
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-xs font-bold flex items-center gap-1"
              >
                <PhoneOff className="w-3.5 h-3.5" /> Stop Sharing
              </button>
            </div>
          </div>

          {chatOpen && (
            <div className="mt-3 pt-2.5 border-t border-slate-800 space-y-2">
              <div className="max-h-36 overflow-y-auto space-y-1.5 text-[11px] pr-1">
                {messages.length === 0 ? (
                  <p className="text-slate-400 italic">Chat with IT Support here...</p>
                ) : (
                  messages.map((m, i) => (
                    <div
                      key={i}
                      className={cn(
                        'p-2 rounded-lg',
                        m.role === 'host' ? 'bg-sky-900/50 text-sky-100' : 'bg-slate-800 text-slate-100',
                      )}
                    >
                      <strong className="text-[10px] block text-slate-300">{m.sender}</strong>
                      <span>{m.text}</span>
                    </div>
                  ))
                )}
                <div ref={chatEndRef} />
              </div>
              <form onSubmit={handleSendChat} className="flex gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Reply to IT Support..."
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-[#F26522] hover:bg-[#d95314] text-white text-xs font-semibold"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          )}
        </div>
      </>
    );
  }

  // Full AnyDesk-Style Remote Desktop Viewer for IT Technician
  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-[130] bg-slate-950/95 flex flex-col text-white select-none"
    >
      {/* Top AnyDesk Toolbar */}
      <div className="px-3 sm:px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-rose-600 flex items-center justify-center shrink-0 shadow-sm">
            <Monitor className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold truncate">{peerName}</span>
              <button
                type="button"
                onClick={handleCopyId}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[10px] text-orange-300 hover:bg-slate-700"
              >
                <span>ID: {formattedId}</span>
                {copiedId ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              </button>
              <span
                className={cn(
                  'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold',
                  connState === 'webrtc' || connState === 'relay'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : connState === 'ended'
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/30',
                )}
              >
                <Wifi className="w-3 h-3" />
                {statusText}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setPointerMode((v) => !v)}
            className={cn(
              'px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 border transition-colors',
              pointerMode
                ? 'bg-rose-600/25 border-rose-500/50 text-rose-200'
                : 'bg-slate-800 border-slate-700 text-slate-300',
            )}
          >
            <MousePointer2 className="w-3.5 h-3.5" /> Pointer
          </button>
          <button
            type="button"
            onClick={() => setFitMode((m) => (m === 'fit' ? 'actual' : 'fit'))}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold"
          >
            {fitMode === 'fit' ? 'Actual Size' : 'Fit Screen'}
          </button>
          <button
            type="button"
            onClick={() => setChatOpen((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold flex items-center gap-1"
          >
            <MessageSquare className="w-3.5 h-3.5 text-sky-400" /> Chat
            {messages.length > 0 && ` (${messages.length})`}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700"
            title="Toggle Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleDisconnect}
            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold flex items-center gap-1"
          >
            <PhoneOff className="w-3.5 h-3.5" /> Disconnect
          </button>
        </div>
      </div>

      {/* Main Viewer Stage + Optional Live Chat Sidebar */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 relative bg-black flex items-center justify-center overflow-auto">
          {!hasRemoteStream && !relayFrame && (
            <div className="text-center space-y-3 p-6 max-w-md">
              <div className="w-14 h-14 rounded-2xl bg-rose-600/20 border border-rose-500/40 flex items-center justify-center mx-auto">
                <Monitor className="w-7 h-7 text-rose-400 animate-pulse" />
              </div>
              <p className="text-sm font-bold text-white">{statusText}</p>
              <p className="text-xs text-slate-400">
                Ask the employee to click <strong className="text-white">Accept &amp; Share Screen</strong> on the popup notification (Desk ID{' '}
                <span className="font-mono text-orange-300">{formattedId}</span>).
              </p>
              <div className="flex items-center justify-center gap-2 text-[11px] text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
                <span>Encrypted WebRTC live stream with automatic relay fallback</span>
              </div>
            </div>
          )}

          <div
            onClick={(e) => handleStageMouse(e, 'click')}
            onMouseMove={(e) => {
              if (e.buttons === 1) handleStageMouse(e, 'move');
            }}
            className={cn(
              'relative',
              !hasRemoteStream && !relayFrame && 'hidden',
              pointerMode && 'cursor-crosshair',
              fitMode === 'fit' ? 'w-full h-full flex items-center justify-center' : 'inline-block',
            )}
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={cn(
                !hasRemoteStream && 'hidden',
                fitMode === 'fit' ? 'max-w-full max-h-full object-contain' : 'max-w-none',
              )}
            />
            {!hasRemoteStream && relayFrame && (
              <img
                src={relayFrame}
                alt="Live remote screen"
                draggable={false}
                className={cn(
                  fitMode === 'fit' ? 'max-w-full max-h-full object-contain' : 'max-w-none',
                )}
              />
            )}
            {pointerDot && (
              <div
                style={{
                  left: `${pointerDot.x * 100}%`,
                  top: `${pointerDot.y * 100}%`,
                }}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
              >
                <span className="block w-5 h-5 rounded-full bg-rose-500/40 border-2 border-rose-400 animate-ping" />
                <span className="absolute inset-0 m-auto w-2 h-2 rounded-full bg-rose-500" />
              </div>
            )}
          </div>
        </div>

        {/* In-Session Chat Sidebar */}
        {chatOpen && (
          <div className="w-72 sm:w-80 bg-slate-900 border-l border-slate-800 flex flex-col shrink-0">
            <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold">Remote Support Chat</span>
              <button type="button" onClick={() => setChatOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
              {messages.length === 0 ? (
                <p className="text-slate-500 text-[11px] italic">Send instructions to the employee here...</p>
              ) : (
                messages.map((m, i) => (
                  <div
                    key={i}
                    className={cn(
                      'p-2 rounded-lg',
                      m.role === 'tech' ? 'bg-rose-600/25 text-white border border-rose-500/30' : 'bg-slate-800 text-slate-100',
                    )}
                  >
                    <strong className="text-[10px] block text-slate-300">{m.sender}</strong>
                    <span>{m.text}</span>
                  </div>
                ))
              )}
              <div ref={chatEndRef} />
            </div>
            <form onSubmit={handleSendChat} className="p-2.5 border-t border-slate-800 flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type message..."
                className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#F26522] hover:bg-[#d95314] text-white text-xs font-semibold"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
