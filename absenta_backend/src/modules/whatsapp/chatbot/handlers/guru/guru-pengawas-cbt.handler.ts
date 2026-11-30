import { prisma } from '@/utils/prisma';
import { getTenantTimezone } from '@/utils/timezone.utils';
import { CbtJadwalService } from '@/modules/cbt/services/cbt-jadwal.service';
import { ChatbotContext } from '../../core/chatbot-context';
import { ChatbotDialogSession, chatbotSessionManager } from '../../core/session-state-manager';

export const CBT_PENGAWAS_FLOW_ID = 'CBT_PENGAWAS_ACTION';

function buildProctorUser(guru: any) {
  return {
    id: guru.user_id || guru.id,
    guru_id: guru.id,
    roleName: 'GURU',
    capabilities: [],
  };
}

function getTodayRangeInTz(tz: string) {
  const now = new Date();
  const dateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const offsetMap: Record<string, string> = {
    'Asia/Jakarta': '+07:00',
    'Asia/Makassar': '+08:00',
    'Asia/Jayapura': '+09:00',
  };
  const offset = offsetMap[tz] || '+07:00';
  const start = new Date(`${dateStr}T00:00:00${offset}`);
  const end = new Date(`${dateStr}T23:59:59.999${offset}`);
  return { start, end, dateStr };
}

function fmtTime(d: Date | string, tz: string) {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(d));
}

function parseIndices(input: string, maxLen: number): number[] {
  const clean = input.trim().toUpperCase();
  if (clean === 'SEMUA' || clean === 'ALL') {
    return Array.from({ length: maxLen }, (_, i) => i);
  }
  const nums = clean
    .split(/[,\s]+/)
    .map((s) => parseInt(s, 10) - 1)
    .filter((n) => !Number.isNaN(n) && n >= 0 && n < maxLen);
  return Array.from(new Set(nums));
}

async function getTodayProctorSchedules(tenantId: string, guru: any) {
  const tz = await getTenantTimezone(tenantId);
  const { start, end } = getTodayRangeInTz(tz);
  const rows = await prisma.cbtJadwalUjian.findMany({
    where: {
      tenant_id: tenantId,
      tanggal_mulai: { gte: start, lte: end },
      OR: [
        { setting_keamanan: { path: ['pengawas_1_id'], equals: guru.id } },
        { setting_keamanan: { path: ['pengawas_2_id'], equals: guru.id } },
        { setting_keamanan: { path: ['proktor_id'], equals: guru.id } },
      ],
    },
    include: {
      BankSoal: {
        select: {
          judul: true,
          Mapel: { select: { nama_mapel: true } },
        },
      },
    },
    orderBy: { tanggal_mulai: 'asc' },
  });
  return { rows, tz };
}

function formatScheduleLine(j: any, idx: number, tz: string) {
  const sec = (j.setting_keamanan as any) || {};
  const room = sec.ruang_ujian || sec.ruang_ujian_nama || 'Ruang';
  const mapel = j.BankSoal?.Mapel?.nama_mapel || j.BankSoal?.judul || j.nama_sesi;
  const jam = `${fmtTime(j.tanggal_mulai, tz)}–${fmtTime(j.tanggal_selesai, tz)}`;
  const token = sec.tokenless ? 'BEBAS TOKEN' : j.token_ujian || '-';
  const stIcon = j.status === 'ACTIVE' ? '🟢' : j.status === 'COMPLETED' ? '✅' : j.status === 'PAUSED' ? '⏸️' : '🟡';
  return `${idx + 1}. ${stIcon} *Ruang ${room}* — ${mapel}\n   Jam: ${jam} | Status: *${j.status}* | Token: *${token}*`;
}

export class GuruPengawasCbtHandler {
  static formatSubMenu(nama: string): string {
    return (
      `🛡️ *Pengawas Ujian CBT — ${nama}*\n\n` +
      `Pilih aksi untuk sesi tugas Anda hari ini:\n\n` +
      `[101] 🔑 Lihat Token & Sesi Hari Ini\n` +
      `[102] ▶️ Aktifkan Sesi Hari Ini\n` +
      `[103] ✅ Selesaikan Sesi Hari Ini\n` +
      `[104] 👥 Status Siswa (Belum / Ujian / Selesai)\n` +
      `[105] 🔓 Buka Blokir Siswa\n` +
      `[106] 🔄 Reset Ulang Siswa (Dari Nol)\n\n` +
      `[0] 🔄 Menu Utama`
    );
  }

  static async handleSubMenu(ctx: ChatbotContext): Promise<string> {
    return this.formatSubMenu(ctx.guru.nama_guru);
  }

  /** [101] Melihat token & daftar sesi pengawas hari ini */
  static async handleLihatTokenHariIni(ctx: ChatbotContext): Promise<string> {
    if (!ctx.tenantId) return '⚠️ Tenant tidak teridentifikasi.';
    const { rows, tz } = await getTodayProctorSchedules(ctx.tenantId, ctx.guru);
    if (rows.length === 0) {
      return `🛡️ *Jadwal Pengawas Hari Ini*\n\nTidak ada sesi ujian CBT yang dijadwalkan untuk Anda hari ini.\n\nKetik *[0]* untuk Menu Utama.`;
    }
    const listText = rows.map((j, i) => formatScheduleLine(j, i, tz)).join('\n\n');
    return (
      `🔑 *Token & Sesi Pengawas Hari Ini (${rows.length} Sesi)*\n\n` +
      `${listText}\n\n` +
      `💡 Ketik *102* Aktifkan • *103* Selesaikan • *104* Status Siswa • *105* Buka Blokir • *106* Reset Siswa`
    );
  }

  /** [102] Mengaktifkan sesi DRAFT/PAUSED hari ini */
  static async handlePromptAktifkan(ctx: ChatbotContext): Promise<string> {
    if (!ctx.tenantId) return '⚠️ Tenant tidak teridentifikasi.';
    const { rows, tz } = await getTodayProctorSchedules(ctx.tenantId, ctx.guru);
    const candidates = rows.filter((r) => r.status === 'DRAFT' || r.status === 'PAUSED');
    if (candidates.length === 0) {
      return `ℹ️ Semua sesi Anda hari ini sudah *ACTIVE* atau *COMPLETED*.\n\nKetik *101* untuk cek token atau *[0]* untuk Menu Utama.`;
    }
    chatbotSessionManager.set(ctx.cleanJid, {
      flowId: CBT_PENGAWAS_FLOW_ID,
      step: 'AWAITING_ACTIVATE_CHOICE',
      payload: { jadwalIds: candidates.map((c) => c.id), tz },
    });
    const list = candidates.map((j, i) => formatScheduleLine(j, i, tz)).join('\n\n');
    return (
      `▶️ *Aktifkan Sesi Ujian Hari Ini*\n\n${list}\n\n` +
      `Balas dengan *NOMOR* sesi (contoh: *1* atau *1,2*) atau ketik *SEMUA* untuk mengaktifkan semuanya.\nKetik *BATAL* untuk membatalkan.`
    );
  }

  /** [103] Menyelesaikan sesi ACTIVE/PAUSED hari ini */
  static async handlePromptSelesaikan(ctx: ChatbotContext): Promise<string> {
    if (!ctx.tenantId) return '⚠️ Tenant tidak teridentifikasi.';
    const { rows, tz } = await getTodayProctorSchedules(ctx.tenantId, ctx.guru);
    const candidates = rows.filter((r) => r.status === 'ACTIVE' || r.status === 'PAUSED');
    if (candidates.length === 0) {
      return `ℹ️ Tidak ada sesi yang sedang *ACTIVE* untuk diselesaikan.\n\nKetik *101* untuk cek daftar sesi atau *[0]* untuk Menu Utama.`;
    }
    chatbotSessionManager.set(ctx.cleanJid, {
      flowId: CBT_PENGAWAS_FLOW_ID,
      step: 'AWAITING_COMPLETE_CHOICE',
      payload: { jadwalIds: candidates.map((c) => c.id), tz },
    });
    const list = candidates.map((j, i) => formatScheduleLine(j, i, tz)).join('\n\n');
    return (
      `✅ *Selesaikan Sesi Ujian Hari Ini*\n\n${list}\n\n` +
      `Balas dengan *NOMOR* sesi (contoh: *1* atau *1,2*) atau ketik *SEMUA*.\nKetik *BATAL* untuk membatalkan.`
    );
  }

  /** [104] Status siswa pada sesi hari ini */
  static async handleStatusSiswa(ctx: ChatbotContext): Promise<string> {
    if (!ctx.tenantId) return '⚠️ Tenant tidak teridentifikasi.';
    const { rows, tz } = await getTodayProctorSchedules(ctx.tenantId, ctx.guru);
    if (rows.length === 0) {
      return `ℹ️ Tidak ada sesi ujian yang Anda awasi hari ini.\n\nKetik *[0]* untuk Menu Utama.`;
    }
    if (rows.length === 1) {
      return this.renderStatusSiswa(ctx.tenantId, rows[0]);
    }
    chatbotSessionManager.set(ctx.cleanJid, {
      flowId: CBT_PENGAWAS_FLOW_ID,
      step: 'AWAITING_STATUS_JADWAL',
      payload: { jadwalIds: rows.map((r) => r.id) },
    });
    const list = rows.map((j, i) => formatScheduleLine(j, i, tz)).join('\n\n');
    return `👥 *Pilih Sesi untuk Cek Status Siswa*\n\n${list}\n\nBalas dengan *NOMOR* sesi (contoh: *1*). Ketik *BATAL* untuk membatalkan.`;
  }

  /** [105] Buka blokir siswa DISQUALIFIED */
  static async handlePromptBukaBlokir(ctx: ChatbotContext): Promise<string> {
    if (!ctx.tenantId) return '⚠️ Tenant tidak teridentifikasi.';
    const { rows, tz } = await getTodayProctorSchedules(ctx.tenantId, ctx.guru);
    if (rows.length === 0) return `ℹ️ Tidak ada sesi ujian hari ini.`;
    if (rows.length === 1) {
      return this.promptBlockedStudents(ctx, rows[0].id);
    }
    chatbotSessionManager.set(ctx.cleanJid, {
      flowId: CBT_PENGAWAS_FLOW_ID,
      step: 'AWAITING_UNBLOCK_JADWAL',
      payload: { jadwalIds: rows.map((r) => r.id) },
    });
    const list = rows.map((j, i) => formatScheduleLine(j, i, tz)).join('\n\n');
    return `🔓 *Pilih Sesi untuk Buka Blokir Siswa*\n\n${list}\n\nBalas dengan *NOMOR* sesi (contoh: *1*). Ketik *BATAL* untuk membatalkan.`;
  }

  /** [106] Reset ulang siswa dari nol */
  static async handlePromptResetSiswa(ctx: ChatbotContext): Promise<string> {
    if (!ctx.tenantId) return '⚠️ Tenant tidak teridentifikasi.';
    const { rows, tz } = await getTodayProctorSchedules(ctx.tenantId, ctx.guru);
    if (rows.length === 0) return `ℹ️ Tidak ada sesi ujian hari ini.`;
    if (rows.length === 1) {
      return this.promptResettableStudents(ctx, rows[0].id);
    }
    chatbotSessionManager.set(ctx.cleanJid, {
      flowId: CBT_PENGAWAS_FLOW_ID,
      step: 'AWAITING_RESET_JADWAL',
      payload: { jadwalIds: rows.map((r) => r.id) },
    });
    const list = rows.map((j, i) => formatScheduleLine(j, i, tz)).join('\n\n');
    return `🔄 *Pilih Sesi untuk Reset Ulang Siswa*\n\n${list}\n\nBalas dengan *NOMOR* sesi (contoh: *1*). Ketik *BATAL* untuk membatalkan.`;
  }

  private static async renderStatusSiswa(tenantId: string, jadwal: any): Promise<string> {
    const peserta: any[] = await CbtJadwalService.getPesertaList(tenantId, jadwal.id, {});
    const standby = peserta.filter((p) => p.status === 'STANDBY');
    const inProg = peserta.filter((p) => p.status === 'IN_PROGRESS');
    const finished = peserta.filter((p) => p.status === 'FINISHED');
    const blocked = peserta.filter((p) => p.status === 'DISQUALIFIED');
    const prefetched = peserta.filter((p) => p.soal_prefetched).length;

    const sec = (jadwal.setting_keamanan as any) || {};
    const room = sec.ruang_ujian || sec.ruang_ujian_nama || 'Ruang';
    const mapel = jadwal.BankSoal?.Mapel?.nama_mapel || jadwal.BankSoal?.judul || jadwal.nama_sesi;

    const standbyNames = standby.slice(0, 25).map((p, i) => `  ${i + 1}. ${p.Siswa?.nama_siswa || '-'}`).join('\n');
    const blockedNames = blocked.map((p, i) => `  ${i + 1}. 🚫 ${p.Siswa?.nama_siswa || '-'}`).join('\n');

    let msg =
      `📊 *Status Siswa — Ruang ${room} (${mapel})*\n\n` +
      `• Total Terdaftar: *${peserta.length}*\n` +
      `• 📥 Soal di HP: *${prefetched}/${peserta.length}*\n` +
      `• 🟢 Sedang Ujian: *${inProg.length}*\n` +
      `• ✅ Selesai: *${finished.length}*\n` +
      `• ⏳ Belum Masuk (Standby): *${standby.length}*\n` +
      `• 🚫 Diblokir/Curang: *${blocked.length}*\n`;

    if (blocked.length > 0) {
      msg += `\n*Siswa Diblokir:*\n${blockedNames}\n`;
    }
    if (standby.length > 0) {
      msg += `\n*Belum Masuk (${standby.length}):*\n${standbyNames}`;
      if (standby.length > 25) msg += `\n  ...dan ${standby.length - 25} siswa lainnya.`;
    }
    msg += `\n\n💡 Ketik *105* Buka Blokir • *106* Reset Siswa • *10* Menu Pengawas`;
    return msg;
  }

  private static async promptBlockedStudents(ctx: ChatbotContext, jadwalId: string): Promise<string> {
    const tenantId = ctx.tenantId || '';
    const peserta: any[] = await CbtJadwalService.getPesertaList(tenantId, jadwalId, {});
    const blocked = peserta.filter((p) => p.status === 'DISQUALIFIED');
    if (blocked.length === 0) {
      return `✅ Tidak ada siswa yang terblokir pada sesi ini.\n\nKetik *10* untuk kembali ke Menu Pengawas.`;
    }
    chatbotSessionManager.set(ctx.cleanJid, {
      flowId: CBT_PENGAWAS_FLOW_ID,
      step: 'AWAITING_UNBLOCK_STUDENT',
      payload: { jadwalId, students: blocked.map((b) => ({ id: b.siswa_id, nama: b.Siswa?.nama_siswa || '-' })) },
    });
    const list = blocked.map((b, i) => `${i + 1}. ${b.Siswa?.nama_siswa || '-'} (${b.Siswa?.nis || '-'})`).join('\n');
    return (
      `🔓 *Daftar Siswa Terblokir (${blocked.length})*\n\n${list}\n\n` +
      `Balas dengan *NOMOR* siswa (contoh: *1* atau *1,2*) atau ketik *SEMUA* untuk membuka blokir.\nKetik *BATAL* untuk membatalkan.`
    );
  }

  private static async promptResettableStudents(ctx: ChatbotContext, jadwalId: string): Promise<string> {
    const tenantId = ctx.tenantId || '';
    const peserta: any[] = await CbtJadwalService.getPesertaList(tenantId, jadwalId, {});
    const active = peserta.filter((p) => p.status !== 'STANDBY');
    if (active.length === 0) {
      return `ℹ️ Belum ada siswa yang memulai ujian pada sesi ini (semua masih STANDBY).\n\nKetik *10* untuk Menu Pengawas.`;
    }
    chatbotSessionManager.set(ctx.cleanJid, {
      flowId: CBT_PENGAWAS_FLOW_ID,
      step: 'AWAITING_RESET_STUDENT',
      payload: {
        jadwalId,
        students: active.map((a) => ({ id: a.siswa_id, nama: a.Siswa?.nama_siswa || '-', status: a.status })),
      },
    });
    const preview = active
      .slice(0, 30)
      .map((a, i) => `${i + 1}. ${a.Siswa?.nama_siswa || '-'} [${a.status}]`)
      .join('\n');
    return (
      `🔄 *Reset Ulang Siswa Dari Nol*\n\n${preview}` +
      (active.length > 30 ? `\n...(${active.length - 30} lainnya, ketik NAMA siswa untuk mencari)` : '') +
      `\n\nBalas dengan *NOMOR* atau ketik *NAMA* siswa yang ingin di-reset ulang dari nol.\nKetik *BATAL* untuk membatalkan.`
    );
  }

  /** Handler lanjutan dialog FSM Pengawas Ujian */
  static async processPendingSession(ctx: ChatbotContext, session: ChatbotDialogSession): Promise<string> {
    const tenantId = ctx.tenantId || '';
    if (!tenantId) {
      chatbotSessionManager.delete(ctx.cleanJid);
      return '⚠️ Tenant tidak teridentifikasi.';
    }
    const text = (ctx.messageText || '').trim();
    const { step, payload = {} } = session;
    const proctorUser = buildProctorUser(ctx.guru);

    if (step === 'AWAITING_ACTIVATE_CHOICE' || step === 'AWAITING_COMPLETE_CHOICE') {
      const jadwalIds: string[] = payload.jadwalIds || [];
      const idxs = parseIndices(text, jadwalIds.length);
      if (idxs.length === 0) {
        return `⚠️ Pilihan tidak valid. Balas dengan nomor *1–${jadwalIds.length}* atau ketik *SEMUA* (atau *BATAL*).`;
      }
      chatbotSessionManager.delete(ctx.cleanJid);
      const isActivate = step === 'AWAITING_ACTIVATE_CHOICE';
      const results: string[] = [];
      for (const idx of idxs) {
        const jId = jadwalIds[idx];
        try {
          const res: any = isActivate
            ? await CbtJadwalService.activateJadwal(tenantId, jId, proctorUser)
            : await CbtJadwalService.completeJadwal(tenantId, jId, proctorUser);
          const room = res?.setting_keamanan?.ruang_ujian || `Sesi #${idx + 1}`;
          results.push(`✅ ${room}: ${isActivate ? `AKTIF (Token: *${res?.token_ujian || '-'}*)` : 'SELESAI'}`);
        } catch (err: any) {
          results.push(`❌ Sesi #${idx + 1}: ${err?.message || 'Gagal'}`);
        }
      }
      return `${isActivate ? '▶️ *Hasil Aktivasi Sesi*' : '✅ *Hasil Penyelesaian Sesi*'}\n\n${results.join('\n')}\n\nKetik *10* untuk Menu Pengawas.`;
    }

    if (step === 'AWAITING_STATUS_JADWAL' || step === 'AWAITING_UNBLOCK_JADWAL' || step === 'AWAITING_RESET_JADWAL') {
      const jadwalIds: string[] = payload.jadwalIds || [];
      const idxs = parseIndices(text, jadwalIds.length);
      if (idxs.length === 0) {
        return `⚠️ Pilihan tidak valid. Balas dengan nomor *1–${jadwalIds.length}* (atau *BATAL*).`;
      }
      const chosenId = jadwalIds[idxs[0]];
      chatbotSessionManager.delete(ctx.cleanJid);

      if (step === 'AWAITING_STATUS_JADWAL') {
        const jadwal = await CbtJadwalService.getById(tenantId, chosenId);
        return this.renderStatusSiswa(tenantId, jadwal);
      }
      if (step === 'AWAITING_UNBLOCK_JADWAL') {
        return this.promptBlockedStudents(ctx, chosenId);
      }
      return this.promptResettableStudents(ctx, chosenId);
    }

    if (step === 'AWAITING_UNBLOCK_STUDENT') {
      const students: Array<{ id: string; nama: string }> = payload.students || [];
      const idxs = parseIndices(text, students.length);
      if (idxs.length === 0) {
        return `⚠️ Pilihan tidak valid. Balas dengan nomor *1–${students.length}* atau *SEMUA* (atau *BATAL*).`;
      }
      chatbotSessionManager.delete(ctx.cleanJid);
      const out: string[] = [];
      for (const idx of idxs) {
        const st = students[idx];
        try {
          await CbtJadwalService.resetPeserta(tenantId, payload.jadwalId, st.id, 'reconnect', proctorUser);
          out.push(`🔓 ${st.nama}: Blokir dibuka (jawaban aman)`);
        } catch (err: any) {
          out.push(`❌ ${st.nama}: ${err?.message || 'Gagal'}`);
        }
      }
      return `*Hasil Buka Blokir Siswa*\n\n${out.join('\n')}\n\nKetik *10* untuk Menu Pengawas.`;
    }

    if (step === 'AWAITING_RESET_STUDENT') {
      const students: Array<{ id: string; nama: string; status: string }> = payload.students || [];
      let chosen: { id: string; nama: string } | undefined;
      if (/^\d+$/.test(text)) {
        const idx = parseInt(text, 10) - 1;
        if (idx >= 0 && idx < students.length) chosen = students[idx];
      } else {
        const q = text.toLowerCase();
        const matches = students.filter((s) => s.nama.toLowerCase().includes(q));
        if (matches.length === 1) chosen = matches[0];
        else if (matches.length > 1) {
          const list = matches.slice(0, 10).map((m) => `• ${m.nama}`).join('\n');
          return `🔍 Ditemukan ${matches.length} siswa:\n${list}\n\nKetik nama yang lebih spesifik atau nomor urutnya (atau *BATAL*).`;
        }
      }

      if (!chosen) {
        return `⚠️ Siswa tidak ditemukan. Balas dengan nomor urut atau nama siswa yang sesuai (atau *BATAL*).`;
      }

      chatbotSessionManager.delete(ctx.cleanJid);
      try {
        await CbtJadwalService.resetPeserta(tenantId, payload.jadwalId, chosen.id, 'retake', proctorUser);
        return `🔄 *Reset Berhasil*\nSiswa *${chosen.nama}* telah di-reset ulang dari nol (status kembali ke STANDBY).\n\nKetik *10* untuk Menu Pengawas.`;
      } catch (err: any) {
        return `❌ Gagal reset *${chosen.nama}*: ${err?.message || 'Error'}`;
      }
    }

    chatbotSessionManager.delete(ctx.cleanJid);
    return this.formatSubMenu(ctx.guru.nama_guru);
  }
}
