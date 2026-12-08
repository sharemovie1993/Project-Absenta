import {
  resolveLastPlatformTouch,
  computeTeacherCompliance360,
  buildComplianceBotGroupMessage,
  normalizeWaPhone,
  type ComplianceEvaluationResult,
} from '../wa-compliance-broadcast.service';

describe('WaComplianceBroadcastService — Evaluasi Kepatuhan 360° & Pesan Bot Grup WA', () => {
  const fixedNow = new Date('2026-12-08T12:00:00.000Z');

  it('menangkap sentuhan terbaru lintas multi-kanal (KBM, App HP, WA Bot, Login Web, Input Nilai)', () => {
    // Login terakhir 30 hari lalu, tapi baru isi Jurnal KBM 2 hari lalu -> harus terdeteksi ACTIVE via Presensi/Jurnal KBM
    const touchActive = resolveLastPlatformTouch(
      {
        lastLoginAt: '2026-11-08T08:00:00.000Z',
        lastKbmTouchAt: '2026-12-06T09:00:00.000Z',
      },
      { now: fixedNow, inactiveDaysThreshold: 7 }
    );
    expect(touchActive.touchSegment).toBe('ACTIVE');
    expect(touchActive.lastTouchChannel).toBe('JURNAL_KBM');
    expect(touchActive.lastTouchChannelLabel).toBe('Presensi/Jurnal KBM');
    expect(touchActive.daysSinceLastTouch).toBe(2);

    // Terakhir chat WA Bot 8 hari lalu -> harus terdeteksi STALE (>= 7 hari)
    const touchStale = resolveLastPlatformTouch(
      {
        lastWaBotInboundAt: '2026-11-30T08:00:00.000Z',
      },
      { now: fixedNow, inactiveDaysThreshold: 7 }
    );
    expect(touchStale.touchSegment).toBe('STALE');
    expect(touchStale.lastTouchChannel).toBe('CHAT_WA_BOT');
    expect(touchStale.daysSinceLastTouch).toBe(8);

    // Belum pernah menyentuh kanal mana pun -> NEVER
    const touchNever = resolveLastPlatformTouch({}, { now: fixedNow });
    expect(touchNever.touchSegment).toBe('NEVER');
    expect(touchNever.lastTouchedAt).toBeNull();
  });

  it('menghitung skor kepatuhan 360° secara adil saat sekolah belum memberlakukan RFID (<5%)', () => {
    const activeTouch = resolveLastPlatformTouch(
      { lastAppSeenAt: '2026-12-07T07:00:00.000Z' },
      { now: fixedNow }
    );

    const nonRfidSchool = computeTeacherCompliance360({
      hasUserAccount: true,
      hasValidWa: true,
      isWaBotConnected: true,
      isAppInstalled: true,
      rfidEnrolled: false,
      isRfidEnforced: false,
      touch: activeTouch,
      inactiveDaysThreshold: 7,
    });
    expect(nonRfidSchool.complianceScore).toBe(100);
    expect(nonRfidSchool.issues).toHaveLength(0);

    const norm = normalizeWaPhone('0838-1705-7115');
    expect(norm).toBe('6283817057115');
  });

  it('merangkai pesan Bot Sistem ke Grup WA sesuai 3 mode toggle penyebutan nama', () => {
    const evaluation: ComplianceEvaluationResult = {
      evaluated_at: fixedNow.toISOString(),
      teachers: [
        {
          guru_id: 'g1',
          user_id: 'u1',
          nama: 'Budi Santoso, S.Pd.',
          nip: '19850101',
          mapel: 'Matematika',
          jabatan: 'Guru',
          no_wa: '081234567890',
          has_valid_wa: true,
          is_wa_bot_connected: true,
          rfid_enrolled: false,
          has_user_account: true,
          has_completed_onboarding: true,
          is_app_installed: true,
          app_version: '2.1.0',
          last_login_at: '2026-11-28T07:00:00.000Z',
          last_touched_at: '2026-11-29T07:00:00.000Z',
          last_touch_channel: 'JURNAL_KBM',
          last_touch_channel_label: 'Presensi/Jurnal KBM',
          days_since_last_touch: 9,
          hours_since_last_touch: 221,
          touch_segment: 'STALE',
          active_channels_count: 2,
          active_channel_labels: ['Presensi/Jurnal KBM', 'Login Portal'],
          kbm_sessions_7d: 0,
          compliance_score: 72,
          issues: ['Sudah 9 hari belum menyentuh platform'],
        },
        {
          guru_id: 'g2',
          user_id: 'u2',
          nama: 'Siti Aminah, M.Pd.',
          nip: '19900202',
          mapel: 'Bahasa Indonesia',
          jabatan: 'Guru',
          no_wa: '081299998888',
          has_valid_wa: true,
          is_wa_bot_connected: false,
          rfid_enrolled: false,
          has_user_account: true,
          has_completed_onboarding: false,
          is_app_installed: false,
          app_version: null,
          last_login_at: null,
          last_touched_at: null,
          last_touch_channel: null,
          last_touch_channel_label: null,
          days_since_last_touch: null,
          hours_since_last_touch: null,
          touch_segment: 'NEVER',
          active_channels_count: 0,
          active_channel_labels: [],
          kbm_sessions_7d: 0,
          compliance_score: 40,
          issues: ['Belum pernah menyentuh platform'],
        },
      ],
      summary: {
        total_guru: 2,
        rfid_enrolled_count: 0,
        rfid_enrolled_pct: 0,
        is_rfid_enforced: false,
        wa_valid_count: 2,
        wa_valid_pct: 100,
        wa_bot_connected_count: 1,
        wa_bot_connected_pct: 50,
        app_installed_count: 1,
        app_installed_pct: 50,
        active_within_threshold_count: 0,
        active_within_threshold_pct: 0,
        active_3d_count: 0,
        warm_count: 0,
        stale_count: 1,
        never_touched_count: 1,
        compliant_80_count: 0,
        partial_50_79_count: 1,
        low_below_50_count: 1,
        inactive_days_threshold: 7,
      },
    };

    // Mode 1 (Default): Sebut daftar >=7 hari + ringkasan belum pernah sentuh
    const defaultMsg = buildComplianceBotGroupMessage({
      schoolName: 'SMKN 1 Contoh',
      evaluation,
      config: {
        inactiveDaysThreshold: 7,
        mentionMode: 'stale_list_never_summary',
        maxNamesListed: 15,
        personaTone: 'friendly_bot',
        customOpening: '',
      },
    });
    expect(defaultMsg).toContain('Kemana aja nih?');
    expect(defaultMsg).toContain('Budi Santoso, S.Pd.');
    expect(defaultMsg).toContain('terakhir sentuh 9 hari lalu via Presensi/Jurnal KBM');
    expect(defaultMsg).toContain('tercatat *1 Guru*');

    // Mode 3: Ringkasan angka saja tanpa sebut nama individu
    const summaryOnlyMsg = buildComplianceBotGroupMessage({
      schoolName: 'SMKN 1 Contoh',
      evaluation,
      config: {
        inactiveDaysThreshold: 7,
        mentionMode: 'summary_only',
        maxNamesListed: 15,
        personaTone: 'friendly_bot',
        customOpening: '',
      },
    });
    expect(summaryOnlyMsg).not.toContain('Budi Santoso, S.Pd.');
    expect(summaryOnlyMsg).not.toContain('Siti Aminah, M.Pd.');
    expect(summaryOnlyMsg).toContain('*1 Guru* terakhir menyentuh platform ≥ 7 hari lalu');
  });
});
