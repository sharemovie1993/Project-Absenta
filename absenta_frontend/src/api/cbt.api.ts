import api from '../lib/axiosInstance';
import type {
  CbtBankContributorsResponse,
  CbtBankSoal,
  CbtSoal,
  CbtJadwalUjian,
  CbtPesertaUjian,
  CbtStudentAnswerItem,
  CbtStudentExamItem,
  CbtTransferNilaiPayload,
  CbtTransferNilaiResponse,
  CbtEventItem,
  CbtTpEventsSummary,
  CbtJenisSoal,
  CbtSoalOpsiPayload,
  CbtEssayGradingDetail,
} from '../types/cbt.types';

// ─── Query Key Factory ──────────────────────────────────────────────────────
export const cbtQueryKeys = {
  all: ['cbt'] as const,
  eventsSummary: () => [...cbtQueryKeys.all, 'events-summary'] as const,
  bankSoal: (params?: Record<string, any>) =>
    params !== undefined
      ? ([...cbtQueryKeys.all, 'bank-soal', params] as const)
      : ([...cbtQueryKeys.all, 'bank-soal'] as const),
  bankSoalDetail: (id?: string) =>
    id !== undefined
      ? ([...cbtQueryKeys.all, 'bank-soal-detail', id] as const)
      : ([...cbtQueryKeys.all, 'bank-soal-detail'] as const),
  bankSoalContributors: (id?: string) =>
    id !== undefined
      ? ([...cbtQueryKeys.all, 'bank-soal-contributors', id] as const)
      : ([...cbtQueryKeys.all, 'bank-soal-contributors'] as const),
  soalList: (bankSoalId?: string) =>
    bankSoalId !== undefined
      ? ([...cbtQueryKeys.all, 'soal-list', bankSoalId] as const)
      : ([...cbtQueryKeys.all, 'soal-list'] as const),
  jadwal: (params?: Record<string, any>) =>
    params !== undefined
      ? ([...cbtQueryKeys.all, 'jadwal', params] as const)
      : ([...cbtQueryKeys.all, 'jadwal'] as const),
  jadwalDetail: (id?: string) =>
    id !== undefined
      ? ([...cbtQueryKeys.all, 'jadwal-detail', id] as const)
      : ([...cbtQueryKeys.all, 'jadwal-detail'] as const),
  pesertaList: (jadwalId?: string, params?: Record<string, any>) =>
    jadwalId !== undefined
      ? params !== undefined
        ? ([...cbtQueryKeys.all, 'peserta-list', jadwalId, params] as const)
        : ([...cbtQueryKeys.all, 'peserta-list', jadwalId] as const)
      : ([...cbtQueryKeys.all, 'peserta-list'] as const),
  myExams: () => [...cbtQueryKeys.all, 'my-exams'] as const,
  nudgeHistory: () => [...cbtQueryKeys.all, 'nudge-history'] as const,
};

// ─── API Client ─────────────────────────────────────────────────────────────
export const cbtApi = {
  // ==========================================
  // 1. BANK SOAL
  // ==========================================
  getBankSoalList: async (params?: Record<string, any>) => {
    const res = await api.get('/cbt/bank-soal', { params });
    return res.data?.data as {
      items: CbtBankSoal[];
      pagination: {
        page: number;
        limit: number;
        totalItems: number;
        totalPages: number;
      };
      counts?: {
        all: number;
        own: number;
        shared: number;
      };
    };
  },

  getBankSoalById: async (id: string) => {
    const res = await api.get(`/cbt/bank-soal/${id}`);
    return res.data?.data as CbtBankSoal;
  },

  createBankSoal: async (payload: Partial<CbtBankSoal>) => {
    const res = await api.post('/cbt/bank-soal', payload);
    return res.data?.data as CbtBankSoal;
  },

  updateBankSoal: async (id: string, payload: Partial<CbtBankSoal>) => {
    const res = await api.put(`/cbt/bank-soal/${id}`, payload);
    return res.data?.data as CbtBankSoal;
  },

  deleteBankSoal: async (id: string) => {
    const res = await api.delete(`/cbt/bank-soal/${id}`);
    return res.data?.data;
  },

  duplicateBankSoal: async (id: string, guruId?: string) => {
    const res = await api.post(`/cbt/bank-soal/${id}/duplicate`, {
      ...(guruId ? { guru_id: guruId } : {}),
    });
    return res.data?.data as CbtBankSoal;
  },

  rolloverBankSoal: async (payload: {
    bank_soal_ids?: string[];
    source_event_id?: string;
    source_tahun_pelajaran_id?: string;
    source_semester_id?: string;
    target_event_id: string;
    target_tahun_pelajaran_id?: string;
    target_semester_id?: string;
    guru_id?: string;
    keep_status?: boolean;
  }) => {
    const res = await api.post('/cbt/bank-soal/rollover', payload);
    return res.data?.data as {
      created_count: number;
      skipped_count: number;
      created_ids: string[];
    };
  },

  getBankContributors: async (id: string) => {
    const res = await api.get(`/cbt/bank-soal/${id}/kontributor`);
    return res.data?.data as CbtBankContributorsResponse;
  },

  updateBankContributors: async (
    id: string,
    payload: {
      guru_ids?: string[];
      contributors?: Array<{
        guru_id: string;
        unit_pengajaran_id?: string | null;
        peran?: 'KOORDINATOR' | 'KONTRIBUTOR';
        can_edit_soal?: boolean;
      }>;
    }
  ) => {
    const res = await api.put(`/cbt/bank-soal/${id}/kontributor`, payload);
    return res.data?.data as CbtBankSoal;
  },

  syncBankContributors: async (id: string) => {
    const res = await api.post(`/cbt/bank-soal/${id}/kontributor/sync`);
    return res.data?.data as CbtBankSoal;
  },

  // ==========================================
  // 2. BUTIR SOAL
  // ==========================================
  getSoalList: async (bankSoalId: string) => {
    const res = await api.get(`/cbt/bank-soal/${bankSoalId}/soal`);
    return res.data?.data as CbtSoal[];
  },

  createSoal: async (bankSoalId: string, payload: Partial<CbtSoal>) => {
    const res = await api.post(`/cbt/bank-soal/${bankSoalId}/soal`, payload);
    return res.data?.data as CbtSoal;
  },

  updateSoal: async (questionId: string, payload: Partial<CbtSoal>) => {
    const res = await api.put(`/cbt/soal/${questionId}`, payload);
    return res.data?.data as CbtSoal;
  },

  deleteSoal: async (questionId: string) => {
    const res = await api.delete(`/cbt/soal/${questionId}`);
    return res.data?.data;
  },

  clearAllSoal: async (bankSoalId: string) => {
    const res = await api.delete(`/cbt/bank-soal/${bankSoalId}/soal`);
    return res.data?.data as { deletedCount: number };
  },

  bulkImportSoal: async (bankSoalId: string, items: Array<Partial<CbtSoal>>) => {
    const res = await api.post(`/cbt/bank-soal/${bankSoalId}/soal/bulk-import`, { items });
    return res.data?.data as { importedCount: number; totalSoal: number };
  },

  parseGoogleForm: async (url: string) => {
    const res = await api.post('/cbt/bank-soal/parse-google-form', { url });
    return res.data?.data as {
      title: string;
      description?: string;
      total_parsed: number;
      items: Array<{
        nomor_urut: number;
        jenis_soal: CbtJenisSoal;
        konten_pertanyaan: string;
        gambar_stimulus_url: string | null;
        bobot: number;
        opsi_jawaban_json: CbtSoalOpsiPayload;
        kunci_jawaban: string;
        pembahasan: string | null;
      }>;
    };
  },

  // ==========================================
  // 3. JADWAL UJIAN & SESI PROCTOR
  // ==========================================
  getJadwalList: async (params?: Record<string, any>) => {
    const res = await api.get('/cbt/jadwal', { params });
    return res.data?.data as {
      items: CbtJadwalUjian[];
      pagination: {
        page: number;
        limit: number;
        totalItems: number;
        totalPages: number;
      };
    };
  },

  getJadwalById: async (id: string) => {
    const res = await api.get(`/cbt/jadwal/${id}`);
    return res.data?.data as CbtJadwalUjian;
  },

  createJadwal: async (payload: Partial<CbtJadwalUjian>) => {
    const res = await api.post('/cbt/jadwal', payload);
    return res.data?.data as CbtJadwalUjian;
  },

  bulkCreateJadwal: async (items: Array<Partial<CbtJadwalUjian>>) => {
    const res = await api.post('/cbt/jadwal/bulk-create', { items });
    return res.data?.data as {
      created_count: number;
      updated_count?: number;
      skipped_count?: number;
      message?: string;
      items: CbtJadwalUjian[];
    };
  },

  bulkDeleteJadwal: async (payload: {
    ids?: string[];
    event_id?: string;
    tahun_pelajaran_id?: string;
    semester_id?: string;
    target_tingkat?: number[];
    force?: boolean;
  }) => {
    const res = await api.post('/cbt/jadwal/bulk-delete', payload);
    return res.data?.data as {
      deleted_count: number;
      message: string;
    };
  },

  bulkUpdatePlotting: async (
    items: Array<{
      jadwal_id: string;
      ruang_ujian?: string;
      pengawas_1_id?: string;
      pengawas_1_nama?: string;
      pengawas_1_nip?: string;
      pengawas_2_id?: string;
      pengawas_2_nama?: string;
      pengawas_2_nip?: string;
      proktor_id?: string;
      proktor_nama?: string;
      proktor_nip?: string;
      tanggal_mulai?: string;
      tanggal_selesai?: string;
    }>
  ) => {
    const res = await api.patch('/cbt/jadwal/bulk-plotting', { items });
    return res.data?.data as { updated_count: number };
  },

  updateJadwal: async (id: string, payload: Partial<CbtJadwalUjian>) => {
    const res = await api.put(`/cbt/jadwal/${id}`, payload);
    return res.data?.data as CbtJadwalUjian;
  },

  deleteJadwal: async (id: string, options?: { remedialOnly?: boolean }) => {
    const res = await api.delete(`/cbt/jadwal/${id}`, {
      params: options?.remedialOnly ? { remedial_only: 'true' } : undefined,
    });
    return res.data?.data as { id: string; is_remedial?: boolean; message: string };
  },

  regenerateToken: async (id: string) => {
    const res = await api.post(`/cbt/jadwal/${id}/regenerate-token`);
    return res.data?.data as { token_ujian: string };
  },

  activateJadwal: async (id: string) => {
    const res = await api.post(`/cbt/jadwal/${id}/activate`);
    return res.data?.data as CbtJadwalUjian;
  },

  pauseJadwal: async (id: string) => {
    const res = await api.post(`/cbt/jadwal/${id}/pause`);
    return res.data?.data as CbtJadwalUjian;
  },

  completeJadwal: async (id: string) => {
    const res = await api.post(`/cbt/jadwal/${id}/complete`);
    return res.data?.data as CbtJadwalUjian;
  },

  bulkMonitoringAction: async (payload: {
    jadwal_ids: string[];
    action: 'RETAKE_ALL' | 'COMPLETE_ALL' | 'UNBLOCK_ALL';
    event_id?: string;
  }) => {
    const res = await api.post('/cbt/jadwal/bulk-monitoring-action', payload);
    return res.data?.data as {
      action: string;
      affected_schedules: number;
      affected_participants: number;
      message: string;
    };
  },

  sendTokensToProctorsWa: async (payload: {
    jadwal_ids: string[];
    custom_note?: string;
  }) => {
    const res = await api.post('/cbt/jadwal/send-tokens-wa', payload);
    return res.data?.data as {
      total_proctors: number;
      sent_count: number;
      skipped_no_phone: string[];
      failed_recipients: string[];
    };
  },

  getPesertaList: async (jadwalId: string, params?: Record<string, any>) => {
    const res = await api.get(`/cbt/jadwal/${jadwalId}/peserta`, { params });
    return res.data?.data as CbtPesertaUjian[];
  },

  resetPeserta: async (jadwalId: string, siswaId: string, mode?: 'reconnect' | 'retake') => {
    const res = await api.post(`/cbt/jadwal/${jadwalId}/peserta/${siswaId}/reset`, { mode });
    return res.data?.data;
  },

  blockAbsentPeserta: async (jadwalId: string, siswaId: string, reason?: string) => {
    const res = await api.post(`/cbt/jadwal/${jadwalId}/peserta/${siswaId}/block-absent`, { reason });
    return res.data?.data;
  },

  grantDispensasiTerlambat: async (jadwalId: string, siswaId: string) => {
    const res = await api.post(`/cbt/jadwal/${jadwalId}/peserta/${siswaId}/dispensasi`);
    return res.data?.data;
  },

  getEssayGradingDetail: async (jadwalId: string, siswaId: string) => {
    const res = await api.get(`/cbt/jadwal/${jadwalId}/peserta/${siswaId}/essay`);
    return res.data?.data as CbtEssayGradingDetail;
  },

  gradeEssayAnswers: async (
    jadwalId: string,
    siswaId: string,
    grades: Array<{ soal_id: string; skor_manual: number; catatan_guru?: string | null }>
  ) => {
    const res = await api.post(`/cbt/jadwal/${jadwalId}/peserta/${siswaId}/grade-essay`, { grades });
    return res.data?.data as {
      siswa_id: string;
      nilai_akhir: number;
      nilai_murni: number;
      bobot_diperoleh: number;
      bobot_total: number;
      jumlah_benar: number;
      jumlah_parsial: number;
      jumlah_salah: number;
      pending_essay_count: number;
    };
  },

  transferToRapor: async (jadwalId: string, payload: CbtTransferNilaiPayload) => {
    const res = await api.post(`/cbt/jadwal/${jadwalId}/transfer-rapor`, payload);
    return res.data?.data as CbtTransferNilaiResponse;
  },

  clearRaporSlot: async (jadwalId: string, payload: CbtTransferNilaiPayload) => {
    const res = await api.post(`/cbt/jadwal/${jadwalId}/clear-rapor-slot`, payload);
    return res.data?.data as {
      cleared_count: number;
      skipped_count: number;
      target_slot: string;
      mapel_id: string;
      tahun_pelajaran_id: string;
      semester_id: string;
    };
  },

  mergeRemedialSessions: async (targetJadwalId: string, sourceJadwalId: string) => {
    const res = await api.post(`/cbt/jadwal/${targetJadwalId}/merge-remedial`, {
      source_jadwal_id: sourceJadwalId,
    });
    return res.data?.data as {
      target_id: string;
      target_nama: string;
      deleted_source_id: string;
      deleted_source_nama: string;
      moved_count: number;
      upgraded_count: number;
      kept_target_count: number;
      total_peserta_target: number;
    };
  },

  getRemedialHistory: async (remedialJadwalId: string) => {
    const res = await api.get(`/cbt/jadwal/${remedialJadwalId}/remedial-history`);
    return res.data?.data as {
      remedial_id: string;
      remedial_nama: string;
      mapel_nama: string;
      kktp: number;
      score_policy: 'max_kktp' | 'highest' | 'murni';
      summary: {
        total_peserta: number;
        selesai_remedial: number;
        belum_selesai: number;
        tuntas_count: number;
        belum_tuntas_count: number;
        susulan_count: number;
        avg_before: number | null;
        avg_after: number | null;
        avg_delta: number | null;
      };
      rows: Array<{
        siswa_id: string;
        nis: string;
        nama_siswa: string;
        kelas_id: string;
        nama_kelas: string;
        is_susulan: boolean;
        before_score: number | null;
        before_status: string;
        after_raw_score: number | null;
        after_score: number | null;
        after_status: string;
        jumlah_benar: number | null;
        jumlah_salah: number | null;
        delta: number | null;
        final_score: number | null;
        is_tuntas: boolean;
        waktu_selesai_remedial: string | null;
      }>;
    };
  },

  getSessionsForRaporPull: async (params: {
    kelas_id: string;
    mapel_id: string;
    tahun_pelajaran_id?: string;
    semester_id?: string;
  }) => {
    const res = await api.get('/cbt/jadwal/for-rapor-pull', { params });
    return (res.data?.data || []) as Array<{
      id: string;
      nama_sesi: string;
      bank_soal_id: string;
      bank_soal_judul: string;
      mapel_nama: string;
      status: string;
      is_remedial: boolean;
      tanggal_mulai: string;
      tanggal_selesai: string;
      finished_count: number;
      total_peserta_kelas: number;
      scores: Array<{
        siswa_id: string;
        nilai_akhir: number;
        status: string;
      }>;
    }>;
  },

  // ==========================================
  // 4. STUDENT EXAM ENGINE
  // ==========================================
  getMyExams: async () => {
    const res = await api.get('/cbt/engine/my-exams');
    return (res.data?.data || []) as CbtStudentExamItem[];
  },

  verifyToken: async (tokenUjian: string, jadwalId?: string) => {
    const res = await api.post('/cbt/engine/verify-token', {
      token_ujian: tokenUjian,
      ...(jadwalId ? { jadwal_id: jadwalId } : {}),
    });
    return res.data?.data as {
      valid: boolean;
      jadwal_id: string;
      nama_sesi: string;
      mapel: string;
      judul_bank: string;
      durasi_menit: number;
      total_soal: number;
      existing_status: string;
    };
  },

  getEncryptedBundle: async (jadwalId: string) => {
    const res = await api.get(`/cbt/engine/jadwal/${jadwalId}/bundle`);
    return res.data?.data as {
      jadwal_id: string;
      bank_soal_id: string;
      nama_sesi: string;
      total_soal: number;
      bundle_hash: string;
      alg: string;
      iv_b64: string;
      payload_b64: string;
    };
  },

  startExamSession: async (payload: {
    jadwal_ujian_id: string;
    token_masuk: string;
    metadata_perangkat?: Record<string, any>;
    cached_bundle_hash?: string;
  }) => {
    const res = await api.post('/cbt/engine/start', payload);
    return res.data?.data as {
      peserta_id: string;
      jadwal_id: string;
      nama_sesi: string;
      durasi_menit: number;
      sisa_waktu_detik: number;
      waktu_mulai: string;
      server_time?: string;
      deadline_at?: string;
      setting_keamanan: any;
      soal: CbtSoal[];
      bundle_unlocked?: boolean;
      bundle_hash?: string;
      bundle_key_b64?: string;
      shuffle_siswa_id?: string;
      shuffle_questions?: boolean;
      shuffle_options?: boolean;
      jawaban_tersimpan: CbtStudentAnswerItem[];
    };
  },

  syncAnswers: async (
    jadwalId: string,
    payload: {
      jawaban: CbtStudentAnswerItem[];
      sisa_waktu_detik: number;
    }
  ) => {
    const res = await api.post(`/cbt/engine/jadwal/${jadwalId}/sync`, payload);
    return res.data?.data as {
      success: boolean;
      synced_items: number;
      server_time?: string;
      server_sisa_waktu_detik?: number;
      deadline_at?: string;
      time_expired?: boolean;
    };
  },

  recordViolation: async (
    jadwalId: string,
    payload: {
      tipe_pelanggaran: string;
      detail?: string;
      waktu?: string;
      soal_nomor?: number;
      soal_id?: string;
    }
  ) => {
    const res = await api.post(`/cbt/engine/jadwal/${jadwalId}/violation`, payload);
    return res.data?.data as {
      success: boolean;
      violation_count: number;
      is_disqualified: boolean;
    };
  },

  submitFinal: async (
    jadwalId: string,
    payload: {
      jawaban_final: CbtStudentAnswerItem[];
      log_pelanggaran?: any[];
    }
  ) => {
    const res = await api.post(`/cbt/engine/jadwal/${jadwalId}/submit`, payload);
    return res.data?.data as {
      success: boolean;
      message: string;
      status: string;
      total_soal: number;
      jumlah_terjawab: number;
      nilai_akhir?: number;
      jumlah_benar?: number;
      jumlah_salah?: number;
    };
  },

  // ==========================================
  // 5. CBT EVENT SETTINGS & HIERARCHY
  // ==========================================
  getEventsSummary: async () => {
    const res = await api.get('/cbt/settings/events');
    return res.data?.data as {
      summary: CbtTpEventsSummary[];
      active_event: CbtEventItem | null;
      total_events: number;
    };
  },

  upsertEvent: async (payload: Partial<CbtEventItem>) => {
    const res = await api.post('/cbt/settings/events', payload);
    return res.data?.data as CbtEventItem;
  },

  setActiveEvent: async (eventId: string) => {
    const res = await api.post('/cbt/settings/events/set-active', { event_id: eventId });
    return res.data?.data as CbtEventItem;
  },

  closeActiveEvent: async () => {
    const res = await api.post('/cbt/settings/events/close-active');
    return res.data?.data as {
      closed_event_name: string | null;
      active_event: CbtEventItem;
    };
  },

  rolloverEvent: async (payload: {
    source_event_id: string;
    target_event_id: string;
    include_room_mappings?: boolean;
    include_days_config?: boolean;
    include_pengawas_candidates?: boolean;
    include_bank_soal?: boolean;
  }) => {
    const res = await api.post('/cbt/settings/events/rollover', payload);
    return res.data?.data as {
      event: CbtEventItem;
      bank_rollover?: { created_count: number; skipped_count: number; created_ids: string[] } | null;
    };
  },

  deleteEvent: async (eventId: string) => {
    const res = await api.delete(`/cbt/settings/events/${eventId}`);
    return res.data;
  },

  broadcastKandidatWa: async (
    eventId: string,
    payload: { message: string; guru_ids?: string[] }
  ) => {
    const res = await api.post(`/cbt/settings/events/${eventId}/kandidat-broadcast-wa`, payload);
    return res.data?.data as {
      queuedCount: number;
      skippedCount: number;
      skippedTeachers: Array<{ id: string; nama_guru: string; reason: string }>;
      totalCandidates: number;
      estimatedSeconds: number;
    };
  },

  // ==========================================
  // 6. RIWAYAT COLEK WHATSAPP (MULTI-DEVICE SYNC)
  // ==========================================
  getNudgeHistory: async () => {
    const res = await api.get('/cbt/settings/nudge-history');
    return (res.data?.data || {}) as Record<string, { sent_at: string; sent_by: string }>;
  },

  recordNudge: async (targetKey: string, senderName?: string) => {
    const res = await api.post('/cbt/settings/nudge-history', {
      target_key: targetKey,
      sender_name: senderName,
    });
    return (res.data?.data || {}) as Record<string, { sent_at: string; sent_by: string }>;
  },

  // ==========================================
  // 7. MATRIKS KESIAPAN BANK SOAL PUBLIK (WA SHAREABLE)
  // ==========================================
  getPublicMatrix: async (tenantSlug?: string) => {
    const url = tenantSlug ? `/public/cbt/${tenantSlug}/matriks-soal` : '/public/cbt/matriks-soal';
    const res = await api.get(url);
    return res.data?.data as {
      tenant: {
        id: string;
        nama_sekolah: string;
        logo_url: string | null;
        subdomain: string | null;
      };
      activeEvent: CbtEventItem | null;
      allEvents: CbtEventItem[];
      activeTp: { id: string; tahun: string } | null;
      rawGuruMapel: any[];
      bankList: CbtBankSoal[];
      nudgeHistory: Record<string, { sent_at: string; sent_by: string }>;
    };
  },

  recordPublicNudge: async (targetKey: string, senderName?: string, tenantSlug?: string) => {
    const url = tenantSlug ? `/public/cbt/${tenantSlug}/nudge` : '/public/cbt/nudge';
    const res = await api.post(url, {
      target_key: targetKey,
      sender_name: senderName,
    });
    return (res.data?.data || {}) as Record<string, { sent_at: string; sent_by: string }>;
  },
};
