import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Video,
  Plus,
  Calendar,
  Clock,
  Users,
  Copy,
  FileText,
  Power,
  Trash2,
  Send,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { meetingApi, type MeetingSessionRecord } from '@/api/meeting.api';
import { Modal, ConfirmModal } from '@/components/ui/Modal';

interface MeetingManagementPanelProps {
  onJoinMeeting: (roomId: string, roomTitle?: string) => void;
  canManage?: boolean;
}

const TARGET_ROLE_OPTIONS = [
  { code: 'ALL', label: 'Semua Guru & Staff' },
  { code: 'WALIKELAS', label: 'Wali Kelas' },
  { code: 'KURIKULUM', label: 'Tim Kurikulum' },
  { code: 'KESISWAAN', label: 'Tim Kesiswaan' },
  { code: 'HUBIN', label: 'Tim Hubin / PKL' },
  { code: 'KAPROG', label: 'Kepala Program (Kaprog)' },
];

export const MeetingManagementPanel: React.FC<MeetingManagementPanelProps> = ({
  onJoinMeeting,
  canManage = true,
}) => {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'LIVE' | 'COMPLETED'>('ALL');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [agenda, setAgenda] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [targetRoles, setTargetRoles] = useState<string[]>(['ALL']);
  const [notifyWa, setNotifyWa] = useState(true);

  const [notulenModalId, setNotulenModalId] = useState<string | null>(null);
  const [confirmEndTarget, setConfirmEndTarget] = useState<MeetingSessionRecord | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<MeetingSessionRecord | null>(null);

  const { data: res, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['communication-meetings'],
    queryFn: () => meetingApi.listMeetings(),
    staleTime: 30 * 1000,
  });

  const { data: notulenRes, isLoading: loadingNotulen } = useQuery({
    queryKey: ['communication-meeting-notulen', notulenModalId],
    queryFn: () => meetingApi.getNotulen(notulenModalId!),
    enabled: Boolean(notulenModalId),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      meetingApi.createMeeting({
        title: title.trim(),
        agenda: agenda.trim() || undefined,
        scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null,
        target_roles: targetRoles,
        notify_wa: notifyWa,
      }),
    onSuccess: (createdRes) => {
      toast.success(
        notifyWa
          ? 'Rapat dibuat & undangan WhatsApp sedang dikirim!'
          : 'Rapat berhasil dijadwalkan!'
      );
      setIsCreateOpen(false);
      setTitle('');
      setAgenda('');
      setScheduledAt('');
      setTargetRoles(['ALL']);
      queryClient.invalidateQueries({ queryKey: ['communication-meetings'] });
      if (!scheduledAt && createdRes?.data?.room_id) {
        onJoinMeeting(createdRes.data.room_id, createdRes.data.title);
      }
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
        'Gagal membuat rapat.';
      toast.error(msg);
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'ACTIVE' | 'COMPLETED' | 'CANCELLED' }) =>
      meetingApi.updateStatus(id, status),
    onSuccess: () => {
      toast.success('Status rapat diperbarui.');
      queryClient.invalidateQueries({ queryKey: ['communication-meetings'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => meetingApi.deleteMeeting(id),
    onSuccess: () => {
      toast.success('Data rapat dihapus.');
      queryClient.invalidateQueries({ queryKey: ['communication-meetings'] });
    },
  });

  const meetings = useMemo(() => {
    const rows = res?.data || [];
    if (statusFilter === 'LIVE') {
      return rows.filter((m) => m.status === 'ACTIVE' || m.status === 'SCHEDULED');
    }
    if (statusFilter === 'COMPLETED') {
      return rows.filter((m) => m.status === 'COMPLETED' || m.status === 'CANCELLED');
    }
    return rows;
  }, [res, statusFilter]);

  const toggleRole = (code: string) => {
    if (code === 'ALL') {
      setTargetRoles(['ALL']);
      return;
    }
    setTargetRoles((prev) => {
      const cleaned = prev.filter((r) => r !== 'ALL');
      if (cleaned.includes(code)) {
        const next = cleaned.filter((r) => r !== code);
        return next.length > 0 ? next : ['ALL'];
      }
      return [...cleaned, code];
    });
  };

  const copyMeetingLink = (roomId: string) => {
    const url = `${window.location.origin}/communication?meeting=${encodeURIComponent(roomId)}`;
    navigator.clipboard.writeText(url);
    toast.success('Tautan rapat disalin!');
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50/60 dark:bg-[#0b141a] overflow-hidden">
      {/* Header */}
      <div className="p-4 sm:p-5 bg-white dark:bg-[#111b21] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Video className="w-4 h-4 text-indigo-600" />
            Manajemen Meeting &amp; Rapat Sekolah
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Jadwalkan rapat virtual, kirim undangan WA otomatis, kelola sesi aktif, dan buka arsip notulen.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => refetch()}
            className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Buat / Jadwalkan Rapat
            </button>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="px-4 sm:px-5 py-2.5 bg-white/70 dark:bg-[#111b21]/70 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
        {[
          { key: 'ALL', label: 'Semua Rapat' },
          { key: 'LIVE', label: 'Aktif & Terjadwal' },
          { key: 'COMPLETED', label: 'Riwayat & Notulen' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setStatusFilter(tab.key as 'ALL' | 'LIVE' | 'COMPLETED')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              statusFilter === tab.key
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Meeting Cards */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
        {isLoading ? (
          <div className="py-12 text-center text-xs text-slate-400">Memuat daftar rapat...</div>
        ) : meetings.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Video className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">Belum ada jadwal atau riwayat rapat</p>
            <p className="text-xs text-slate-400">Klik tombol &ldquo;Buat / Jadwalkan Rapat&rdquo; untuk memulai rapat virtual baru.</p>
          </div>
        ) : (
          meetings?.map((m) => {
            const isLive = m.status === 'ACTIVE';
            const isScheduled = m.status === 'SCHEDULED';
            const timeRef = m.scheduled_at || m.started_at;
            return (
              <div
                key={m.id}
                className="p-4 rounded-2xl bg-white dark:bg-[#111b21] border border-slate-200 dark:border-slate-800 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide ${
                        isLive
                          ? 'bg-emerald-100 text-emerald-700'
                          : isScheduled
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {isLive ? '● Sedang Berlangsung' : isScheduled ? 'Terjadwal' : m.status === 'CANCELLED' ? 'Dibatalkan' : 'Selesai'}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">{m.room_id}</span>
                    {Boolean(m.live_participants && m.live_participants > 0) && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                        <Users className="w-3 h-3" /> {m.live_participants} online
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                    {m.title}
                  </h3>
                  {m.agenda && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{m.agenda}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      {new Date(timeRef).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> Host: {m.host_name || 'Admin'}
                    </span>
                    {Boolean(m.message_count && m.message_count > 0) && (
                      <span>{m.message_count} pesan/catatan</span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {(isLive || isScheduled) && (
                    <>
                      <button
                        type="button"
                        onClick={() => onJoinMeeting(m.room_id, m.title)}
                        className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Video className="w-3.5 h-3.5" />
                        Gabung
                      </button>
                      <button
                        type="button"
                        onClick={() => copyMeetingLink(m.room_id)}
                        className="h-8 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                        title="Salin tautan rapat"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Link
                      </button>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => setConfirmEndTarget(m)}
                          className="h-8 px-2.5 rounded-xl bg-amber-50 text-amber-700 hover:bg-amber-100 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          title="Akhiri / Tutup Rapat"
                        >
                          <Power className="w-3.5 h-3.5" />
                          Akhiri
                        </button>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotulenModalId(m.id)}
                    className="h-8 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Notulen
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteTarget(m)}
                      className="h-8 w-8 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center justify-center cursor-pointer"
                      title="Hapus"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modal Buat / Jadwalkan Rapat */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Buat / Jadwalkan Rapat Sekolah"
        description="Rapat mendukung hingga 150 peserta dengan LiveKit SFU & undangan WhatsApp otomatis."
        size="lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim().length < 3) {
              toast.error('Judul rapat minimal 3 karakter.');
              return;
            }
            createMutation.mutate();
          }}
          className="p-4 space-y-4"
        >
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
              Topik / Judul Rapat <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Rapat Pleno Kenaikan Kelas & Kurikulum"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
              Agenda Rapat (Opsional)
            </label>
            <textarea
              rows={2}
              value={agenda}
              onChange={(e) => setAgenda(e.target.value)}
              placeholder="Ringkasan poin pembahasan rapat..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
              Jadwal Mulai <span className="text-slate-400 font-normal">(Kosongkan untuk rapat langsung sekarang)</span>
            </label>
            <input
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
              Target Undangan
            </label>
            <div className="flex flex-wrap gap-1.5">
              {TARGET_ROLE_OPTIONS?.map((opt) => {
                const selected = targetRoles.includes(opt.code);
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => toggleRole(opt.code)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={notifyWa}
              onChange={(e) => setNotifyWa(e.target.checked)}
              className="rounded border-slate-300"
            />
            <Send className="w-3.5 h-3.5 text-emerald-600" />
            Kirim undangan &amp; tautan rapat otomatis via WhatsApp Gateway
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setIsCreateOpen(false)}
              className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
            >
              {createMutation.isPending ? 'Menyimpan...' : scheduledAt ? 'Simpan Jadwal' : 'Mulai Rapat Sekarang'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Notulen & Arsip Chat */}
      <Modal
        isOpen={Boolean(notulenModalId)}
        onClose={() => setNotulenModalId(null)}
        title={`Notulen & Riwayat Rapat — ${notulenRes?.data?.session?.title || ''}`}
        size="lg"
      >
        <div className="p-4 space-y-3 max-h-[70vh] overflow-y-auto">
          {loadingNotulen ? (
            <div className="py-8 text-center text-xs text-slate-400">Memuat notulen...</div>
          ) : (
            <>
              {notulenRes?.data?.session?.agenda && (
                <div className="p-3 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800 text-xs">
                  <div className="font-bold text-indigo-800 dark:text-indigo-300 mb-0.5">Agenda:</div>
                  <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{notulenRes.data.session.agenda}</p>
                </div>
              )}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Riwayat Catatan &amp; Percakapan ({notulenRes?.data?.messages?.length || 0})
                </div>
                {(notulenRes?.data?.messages || []).length === 0 ? (
                  <p className="text-xs text-slate-400 italic">Belum ada catatan percakapan atau notulen pada rapat ini.</p>
                ) : (
                  notulenRes?.data?.messages?.map((msg) => (
                    <div key={msg.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700 text-xs">
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-0.5">
                        <span>{msg.sender_name} {msg.sender_role ? `(${msg.sender_role})` : ''}</span>
                        <span className="text-slate-400 font-normal">
                          {new Date(msg.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{msg.message}</p>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </Modal>

      <ConfirmModal
        isOpen={Boolean(confirmEndTarget)}
        onClose={() => setConfirmEndTarget(null)}
        onConfirm={() => {
          if (confirmEndTarget) {
            statusMutation.mutate({ id: confirmEndTarget.id, status: 'COMPLETED' });
          }
        }}
        title="Akhiri Sesi Rapat"
        message={`Tandai rapat "${confirmEndTarget?.title || ''}" sebagai Selesai dan tutup ruang live?`}
        confirmText="Akhiri Rapat"
        cancelText="Batal"
        variant="warning"
      />

      <ConfirmModal
        isOpen={Boolean(confirmDeleteTarget)}
        onClose={() => setConfirmDeleteTarget(null)}
        onConfirm={() => {
          if (confirmDeleteTarget) {
            deleteMutation.mutate(confirmDeleteTarget.id);
          }
        }}
        title="Hapus Data Rapat"
        message={`Hapus jadwal/riwayat rapat "${confirmDeleteTarget?.title || ''}" beserta catatannya?`}
        confirmText="Hapus"
        cancelText="Batal"
        variant="danger"
      />
    </div>
  );
};
