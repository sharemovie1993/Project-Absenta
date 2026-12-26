import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { z } from 'zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { 
  ChatBubbleLeftRightIcon, 
  PlusIcon, 
  MagnifyingGlassIcon,
  ChevronLeftIcon,
  ArrowPathIcon,
  VideoCameraIcon
} from '@heroicons/react/24/outline';
import { 
  internalCommunicationApi, 
  communicationKeys, 
  type InternalThreadItem,
  type InternalThreadCategory,
  type InternalThreadPriority,
  type InternalThreadType,
  type InternalThreadStatus 
} from '@/api/internal-communication.api';
import { AcademicPageLayout } from '@/components/academic/AcademicPageLayout';
import { InfraErrorBoundary } from '@/components/superadmin/infra/InfraErrorBoundary';
import { ChatConversationPanel } from '@/components/communication/ChatConversationPanel';
import { NewConversationModal } from '@/components/communication/NewConversationModal';
import { ChatAvatar } from '@/components/communication/ThreadProfileModal';
import { IncomingCallModal } from '@/components/communication/calling/IncomingCallModal';
import { ActiveCallOverlay } from '@/components/communication/calling/ActiveCallOverlay';
import { VirtualMeetingModal } from '@/components/communication/meeting/VirtualMeetingModal';
import { MeetingManagementPanel } from '@/components/communication/meeting/MeetingManagementPanel';
import { useWebRTCCall } from '@/hooks/communication/useWebRTCCall';
import { useSocket } from '@/hooks/useSocket';
import { useAuthStore } from '@/store/authStore';
import { formatDate } from '@/utils/layoutUtils';
import { playNotificationSound } from '@/utils/audioUtils';
import { Button, SectionCard } from '@/components/ui';
import toast from 'react-hot-toast';

const searchFilterSchema = z.object({
  query: z.string().optional(),
});

interface ActiveMeetingItem {
  roomId: string;
  roomTitle: string;
  hostName: string;
  hostRole?: string;
  startedAt: string;
  participantCount: number;
  participants: unknown[];
}

export default function CommunicationCenterPage() {
  const queryClient = useQueryClient();
  const { socket } = useSocket();
  const { user } = useAuthStore();

  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'UNREAD' | 'GROUP' | 'KELAS_BINAAN' | 'DISPOSISI' | 'DIRECT'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isNewModalOpen, setIsNewModalOpen] = useState<boolean>(false);
  const [newModalTab, setNewModalTab] = useState<'DIRECT' | 'DISPOSISI' | 'BROADCAST'>('DIRECT');
  const [isMeetingModalOpen, setIsMeetingModalOpen] = useState<boolean>(false);
  const [workspaceMode, setWorkspaceMode] = useState<'chat' | 'meetings'>('chat');

  const defaultRoom = user?.tenant_id ? `kbm-${user.tenant_id.slice(0, 8)}` : 'kbm-sekolah-2026';
  const [meetingRoomId, setMeetingRoomId] = useState<string>(defaultRoom);
  const [meetingRoomTitle, setMeetingRoomTitle] = useState<string>('Ruang Rapat Sekolah');
  const [activeMeetings, setActiveMeetings] = useState<ActiveMeetingItem[]>([]);

  // Check URL query parameters for ?meeting=xyz
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const meetingParam = params.get('meeting');
    if (meetingParam) {
      setMeetingRoomId(meetingParam);
      setIsMeetingModalOpen(true);
    }
  }, []);

  // Listen for Live Ongoing Meetings in School Tenant
  useEffect(() => {
    if (!socket) return;
    socket.emit('meeting:get_active_list');

    const handleActiveMeetings = (list: unknown[]) => {
      setActiveMeetings((list || []) as ActiveMeetingItem[]);
    };

    socket.on('meeting:active_list_update', handleActiveMeetings);

    return () => {
      socket.off('meeting:active_list_update', handleActiveMeetings);
    };
  }, [socket]);

  const resolvedUserRole = useMemo(() => {
    const raw = (user as any)?.role;
    if (!raw) return (user as any)?.roleName || 'Staff';
    if (typeof raw === 'object') return String(raw.name || raw.label || 'Staff');
    return String(raw);
  }, [user]);

  const canBroadcast = useMemo(() => {
    const r = resolvedUserRole.toUpperCase();
    if (['SUPERADMIN', 'ADMIN', 'KEPALA_SEKOLAH', 'TU'].includes(r)) return true;
    const jabatanList: string[] = Array.isArray((user as any)?.jabatan_list)
      ? (user as any).jabatan_list
      : Array.isArray((user as any)?.guru_profile?.jabatan_list)
      ? (user as any).guru_profile.jabatan_list
      : [];
    const structuralTokens = ['KEPALA', 'WAKA', 'KURIKULUM', 'KESISWAAN', 'HUMAS', 'SARPRAS', 'KAPROG', 'KOORDINATOR'];
    return jabatanList.some((j) =>
      structuralTokens.some((tok) => String(j || '').toUpperCase().includes(tok))
    );
  }, [resolvedUserRole, user]);

  // ── WebRTC Calling Hook ───────────────────────────────────────────────────
  const {
    callState,
    callType,
    targetUser,
    incomingCall,
    isAudioMuted,
    isVideoDisabled,
    isRemoteAudioMuted,
    isRemoteVideoDisabled,
    isScreenSharing,
    isMinimized,
    callDuration,
    localStream,
    remoteStream,
    startCall,
    acceptCall,
    rejectCall,
    endCall,
    toggleMuteAudio,
    toggleDisableVideo,
    toggleScreenShare,
    setIsMinimized
  } = useWebRTCCall();

  // ── React Query: Threads List (Pilar 31) ──────────────────────────────────
  const { 
    data: threadsData, 
    isLoading: isLoadingThreads, 
    refetch: refetchThreads, 
    isFetching 
  } = useQuery({
    queryKey: communicationKeys.threadList({ 
      category: activeFilter === 'DISPOSISI' ? 'DISPOSISI' : undefined,
      type: activeFilter === 'DIRECT' ? 'DIRECT' : (activeFilter === 'GROUP' || activeFilter === 'KELAS_BINAAN') ? 'GROUP' : undefined,
      is_unread: activeFilter === 'UNREAD' ? true : undefined,
      search: searchQuery || undefined
    }),
    queryFn: () => internalCommunicationApi.getThreads({
      category: activeFilter === 'DISPOSISI' ? 'DISPOSISI' : undefined,
      type: activeFilter === 'DIRECT' ? 'DIRECT' : (activeFilter === 'GROUP' || activeFilter === 'KELAS_BINAAN') ? 'GROUP' : undefined,
      is_unread: activeFilter === 'UNREAD' ? true : undefined,
      search: searchQuery || undefined
    }),
    staleTime: 1000 * 15,
  });

  const syncGroupsMutation = useMutation({
    mutationFn: () => internalCommunicationApi.syncAutoGroups(),
    onSuccess: (stats) => {
      toast.success(
        `Grup Otomatis Tersinkronisasi: ${stats?.kelasGroups || 0} Grup Kelas & ${stats?.jabatanGroups || 0} Grup Jabatan!`
      );
      queryClient.invalidateQueries({ queryKey: communicationKeys.allThreads });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menyinkronkan grup otomatis');
    },
  });

  const threads = useMemo(() => {
    if (Array.isArray(threadsData)) return threadsData;
    return ((threadsData as any)?.data || []) as InternalThreadItem[];
  }, [threadsData]);

  // ── Socket realtime thread update ─────────────────────────────────────────
  useEffect(() => {
    if (!socket) return;

    const handleThreadUpdate = (data: any) => {
      queryClient.invalidateQueries({ queryKey: communicationKeys.allThreads });
      const senderId = data?.senderId || data?.message?.sender_id;
      if (senderId && senderId !== user?.id) {
        try {
          if (localStorage.getItem('absenta_chat_muted') !== '1') {
            playNotificationSound();
          }
        } catch {}
      }
    };

    socket.on('communication:thread_updated', handleThreadUpdate);
    socket.on('communication:new_message', handleThreadUpdate);
    socket.on('internal_comm:new_message', handleThreadUpdate);
    socket.on('internal_comm:new_thread', handleThreadUpdate);
    socket.on('internal_comm:broadcast', handleThreadUpdate);

    return () => {
      socket.off('communication:thread_updated', handleThreadUpdate);
      socket.off('communication:new_message', handleThreadUpdate);
      socket.off('internal_comm:new_message', handleThreadUpdate);
      socket.off('internal_comm:new_thread', handleThreadUpdate);
      socket.off('internal_comm:broadcast', handleThreadUpdate);
    };
  }, [socket, queryClient]);

  // ── Mutations ─────────────────────────────────────────────────────────────
  const markReadMutation = useMutation({
    mutationFn: (threadId: string) => internalCommunicationApi.markThreadAsRead(threadId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: communicationKeys.allThreads });
    }
  });

  const changeStatusMutation = useMutation({
    mutationFn: ({ threadId, status }: { threadId: string; status: InternalThreadStatus }) => 
      internalCommunicationApi.updateThreadStatus(threadId, status),
    onSuccess: () => {
      toast.success('Status thread berhasil diperbarui');
      queryClient.invalidateQueries({ queryKey: communicationKeys.allThreads });
    }
  });

  const handleSelectThread = useCallback((thread: InternalThreadItem) => {
    setSelectedThreadId(thread.id);
    if (thread.isUnread) {
      markReadMutation.mutate(thread.id);
    }
  }, [markReadMutation]);

  const handleStartDirectCall = useCallback((recipientId: string, recipientName: string, type: 'audio' | 'video' = 'audio') => {
    void startCall(
      { id: recipientId, name: recipientName },
      type === 'video' ? 'VIDEO' : 'AUDIO',
      selectedThreadId || undefined
    );
  }, [startCall, selectedThreadId]);

  const handleJoinSchoolMeeting = useCallback((roomIdToJoin?: string) => {
    if (roomIdToJoin) {
      setMeetingRoomId(roomIdToJoin);
    } else {
      setMeetingRoomId(defaultRoom);
    }
    setIsMeetingModalOpen(true);
  }, [defaultRoom]);

  const formatThreadDate = useCallback((dateStr?: string | null) => {
    if (!dateStr) return '';
    return formatDate(dateStr, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }, []);

  const breadcrumbs = useMemo(() => [
    { label: 'Pusat Komunikasi', path: '/communication' }
  ], []);

  return (
    <InfraErrorBoundary>
      <AcademicPageLayout
        title="Pusat Komunikasi Guru & Staf"
        description="Ruang kolaborasi instan, pesan koordinasi internal, disposisi, dan video conference sekolah."
        breadcrumbs={breadcrumbs}
        hardeningModuleKey="communication_center"
        instruction={{
          title: "Panduan Pusat Komunikasi",
          description: "Gunakan fitur ini untuk komunikasi real-time, disposisi surat dinas, dan panggilan video antar guru/staf.",
          items: [
            { text: "Pilih thread percakapan di kolom kiri untuk membuka ruang obrolan." },
            { text: "Gunakan tombol Ruang Rapat Virtual untuk bergabung ke conference sekolah." },
            { text: "Filter pesan berdasarkan Belum Dibaca, Disposisi, atau Obrolan Langsung." }
          ]
        }}
      >
        <SectionCard fullWidth className="flex flex-col w-full min-w-0 border-none shadow-none bg-transparent p-0">
          {/* Workspace Mode Switcher */}
          <div className="flex items-center gap-2 mb-3">
            <button
              type="button"
              onClick={() => setWorkspaceMode('chat')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                workspaceMode === 'chat'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <span>💬</span>
              <span>Obrolan &amp; Disposisi</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceMode('meetings')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                workspaceMode === 'meetings'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <VideoCameraIcon className="w-4 h-4" />
              <span>Manajemen Rapat</span>
            </button>
          </div>

          <div className="h-[750px] flex bg-slate-100 dark:bg-slate-950 overflow-hidden font-sans border border-slate-200 dark:border-slate-800 rounded-3xl relative shadow-sm">
            {workspaceMode === 'meetings' ? (
              <div className="flex-1 w-full h-full overflow-hidden">
                <MeetingManagementPanel
                  onJoinMeeting={(rid, rtitle) => {
                    setMeetingRoomId(rid);
                    if (rtitle) setMeetingRoomTitle(rtitle);
                    setIsMeetingModalOpen(true);
                  }}
                  canManage={canBroadcast}
                />
              </div>
            ) : (
              <>
            {/* ── LEFT PANEL: THREAD LIST ────────────────────────────────────────── */}
            <aside 
              className={`w-full md:w-96 lg:w-[400px] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col shrink-0 ${
                selectedThreadId ? 'hidden md:flex' : 'flex'
              }`}
            >
              {/* Header Bar */}
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between shrink-0 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center text-xs font-bold shrink-0 shadow-sm">
                    {user?.full_name?.substring(0, 2).toUpperCase() || 'ST'}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate max-w-[130px]">
                      {user?.full_name || 'Staff User'}
                    </p>
                    <p className="text-[10px] text-slate-400 truncate">
                      {resolvedUserRole}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                  {canBroadcast && (
                    <>
                      <Button
                        variant="toolbarOutline"
                        size="toolbar"
                        disabled={syncGroupsMutation.isPending}
                        onClick={() => syncGroupsMutation.mutate()}
                        className="flex items-center gap-1 text-teal-600 dark:text-teal-400 font-bold rounded-xl"
                        title="Sinkronkan Otomatis Grup Kelas & Grup Jabatan"
                      >
                        <ArrowPathIcon className={`w-3.5 h-3.5 ${syncGroupsMutation.isPending ? 'animate-spin' : ''}`} />
                        <span>Grup</span>
                      </Button>
                      <Button
                        variant="toolbarOutline"
                        size="toolbar"
                        onClick={() => {
                          setNewModalTab('BROADCAST');
                          setIsNewModalOpen(true);
                        }}
                        className="flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-bold rounded-xl"
                        title="Kirim Siaran Broadcast ke Seluruh Pengguna"
                      >
                        <span>📢</span>
                        <span>Broadcast</span>
                      </Button>
                    </>
                  )}
                  <Button
                    variant="toolbarOutline"
                    size="toolbar"
                    onClick={() => handleJoinSchoolMeeting()}
                    className="flex items-center gap-1 text-emerald-600 font-bold rounded-xl"
                    title="Buka Ruang Rapat Virtual"
                  >
                    <VideoCameraIcon className="w-4 h-4" />
                    Rapat
                  </Button>
                  <Button
                    variant="toolbarPrimary"
                    size="toolbar"
                    onClick={() => {
                      setNewModalTab('DIRECT');
                      setIsNewModalOpen(true);
                    }}
                    className="flex items-center gap-1 font-bold rounded-xl shadow-sm"
                    title="Obrolan Baru"
                  >
                    <PlusIcon className="w-4 h-4" />
                    Baru
                  </Button>
                </div>
              </div>

              {/* Search & Filter Chips */}
              <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
                <div className="relative">
                  <MagnifyingGlassIcon className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    id="comm-search-input"
                    aria-label="Cari percakapan"
                    type="text"
                    placeholder="Cari obrolan..."
                    value={searchQuery}
                    onChange={(e) => {
                      const parsed = searchFilterSchema.safeParse({ query: e.target.value });
                      if (parsed.success) {
                        setSearchQuery(e.target.value);
                      }
                    }}
                    className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl bg-slate-100 dark:bg-slate-800 border-none text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                  {(['ALL', 'UNREAD', 'GROUP', 'KELAS_BINAAN', 'DISPOSISI', 'DIRECT'] as const)?.map((filterKey) => (
                    <button
                      key={filterKey}
                      type="button"
                      onClick={() => setActiveFilter(filterKey)}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                        activeFilter === filterKey
                          ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-200'
                      }`}
                    >
                      {filterKey === 'ALL' && 'Semua'}
                      {filterKey === 'UNREAD' && 'Belum Dibaca'}
                      {filterKey === 'GROUP' && '👥 Grup'}
                      {filterKey === 'KELAS_BINAAN' && '🏫 Kelas Binaan'}
                      {filterKey === 'DISPOSISI' && 'Disposisi'}
                      {filterKey === 'DIRECT' && 'Langsung'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Thread list items */}
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
                {isLoadingThreads ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    <div className="animate-spin rounded-full h-6 w-6 border-2 border-emerald-500 border-t-transparent mx-auto mb-2" />
                    Memuat percakapan...
                  </div>
                ) : (activeFilter === 'KELAS_BINAAN'
                    ? threads.filter((t) => t.type === 'GROUP' && (t as any)?.context_ref?.groupScope === 'KELAS')
                    : threads
                  ).length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    Tidak ada percakapan ditemukan.
                  </div>
                ) : (
                  (activeFilter === 'KELAS_BINAAN'
                    ? threads.filter((t) => t.type === 'GROUP' && (t as any)?.context_ref?.groupScope === 'KELAS')
                    : threads
                  )?.map((t) => {
                    const isSelected = t.id === selectedThreadId;
                    return (
                      <div
                        key={t.id}
                        onClick={() => handleSelectThread(t)}
                        className={`px-3.5 py-3 flex items-center gap-3 cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-slate-100 dark:bg-slate-800'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <ChatAvatar
                          src={(t as any).avatar || (t as any).otherUser?.avatar}
                          name={t.title}
                          size="md"
                          isBroadcast={Boolean((t as any)?.context_ref?.isBroadcast) || String(t.title || '').startsWith('📢')}
                          isGroup={t.type === 'GROUP'}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs text-slate-800 dark:text-slate-100 truncate">
                              {t.title}
                            </span>
                            <span className="text-[10px] text-slate-400 shrink-0">
                              {formatThreadDate(t.last_message_at || t.updated_at)}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {t.last_message || 'Belum ada pesan'}
                          </p>
                        </div>
                        {t.isUnread && (
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </aside>

            {/* ── RIGHT MAIN CHAT CONVERSATION PANEL ───────────────────────────── */}
            <main className="flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-950 overflow-hidden">
              {selectedThreadId ? (
                <>
                  <div className="md:hidden px-3 py-2 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedThreadId(null)}
                      className="p-1 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                    >
                      <ChevronLeftIcon className="w-5 h-5" />
                    </button>
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">Kembali ke Daftar</span>
                  </div>

                  <ChatConversationPanel
                    threadId={selectedThreadId}
                    onSwitchThread={(newTid) => setSelectedThreadId(newTid)}
                    onStartAudioCall={(recId, recName) => handleStartDirectCall(recId, recName, 'audio')}
                    onStartVideoCall={(recId, recName) => handleStartDirectCall(recId, recName, 'video')}
                    onJoinVirtualMeeting={() => handleJoinSchoolMeeting()}
                  />
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-400">
                  <div className="w-20 h-20 rounded-full bg-white dark:bg-slate-900 text-emerald-500 flex items-center justify-center mb-4 shadow-sm border border-slate-200 dark:border-slate-800">
                    <ChatBubbleLeftRightIcon className="w-10 h-10" />
                  </div>
                  <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                    Pusat Komunikasi Absenta
                  </h3>
                  <p className="text-xs text-slate-400 max-w-sm mt-1">
                    Pilih salah satu percakapan di kolom sebelah kiri atau buat obrolan baru untuk memulai koordinasi.
                  </p>
                </div>
              )}
            </main>
              </>
            )}
          </div>
        </SectionCard>
      </AcademicPageLayout>

      {/* Modals & Overlays */}
      {isNewModalOpen && (
        <NewConversationModal
          isOpen={isNewModalOpen}
          initialTab={newModalTab}
          onClose={() => setIsNewModalOpen(false)}
          onCreated={(threadId) => {
            setIsNewModalOpen(false);
            setSelectedThreadId(threadId);
            queryClient.invalidateQueries({ queryKey: communicationKeys.allThreads });
          }}
        />
      )}

      {isMeetingModalOpen && (
        <VirtualMeetingModal
          isOpen={isMeetingModalOpen}
          onClose={() => setIsMeetingModalOpen(false)}
          roomId={meetingRoomId}
          roomTitle={meetingRoomTitle}
          userId={user?.id || 'guest-staff'}
          userName={user?.full_name || 'Staff User'}
          userRole={resolvedUserRole}
        />
      )}

      {incomingCall && (
        <IncomingCallModal
          incomingCall={incomingCall}
          onAccept={acceptCall}
          onReject={rejectCall}
        />
      )}

      {callState !== 'IDLE' && callState !== 'RINGING' && (
        <ActiveCallOverlay
          callState={callState}
          callType={callType}
          targetUser={targetUser}
          callDuration={callDuration}
          isAudioMuted={isAudioMuted}
          isVideoDisabled={isVideoDisabled}
          isRemoteAudioMuted={isRemoteAudioMuted}
          isRemoteVideoDisabled={isRemoteVideoDisabled}
          isScreenSharing={isScreenSharing}
          isMinimized={isMinimized}
          localStream={localStream}
          remoteStream={remoteStream}
          onEndCall={endCall}
          onToggleMuteAudio={toggleMuteAudio}
          onToggleDisableVideo={toggleDisableVideo}
          onToggleScreenShare={toggleScreenShare}
          onSetMinimized={setIsMinimized}
        />
      )}
    </InfraErrorBoundary>
  );
}
