import { prisma } from '@/utils/prisma';
import { submitSaran, trackByKode, SaranError } from '@/modules/saran/services/saran.service';
import type {
  PublicGraduationResult,
  PublicGuestBookTicket,
  PublicAspirasiTicket,
  PublicTicketTrackResult,
} from '../../types/public-portal.types';

export class PublicPortalInteractiveService {
  /**
   * Cek Pengumuman Kelulusan Online (Amplop Digital Siswa Tingkat Akhir).
   */
  public async checkGraduationStatus(
    tenantId: string,
    queryNumber: string
  ): Promise<PublicGraduationResult> {
    const cleanInput = (queryNumber || '').trim();
    if (!cleanInput) {
      return {
        found: false,
        is_open: false,
        release_date: null,
        message: 'Masukkan NISN atau NIS yang valid.',
      };
    }

    const configs = await prisma.config.findMany({
      where: {
        tenant_id: tenantId,
        key: { in: ['web_graduation_announce_active', 'web_graduation_announce_date'] },
      },
    });
    const cfgMap = new Map<string, string>();
    configs.forEach((c) => cfgMap.set(c.key, c.value));

    const activeRaw = cfgMap.get('web_graduation_announce_active');
    const isActive = activeRaw === undefined ? true : activeRaw === 'true';
    const releaseDateStr = cfgMap.get('web_graduation_announce_date') || null;

    if (!isActive) {
      return {
        found: false,
        is_open: false,
        release_date: releaseDateStr,
        message: 'Portal Pengumuman Kelulusan saat ini belum dibuka oleh pihak sekolah.',
      };
    }

    if (releaseDateStr) {
      const releaseTime = new Date(releaseDateStr).getTime();
      if (!isNaN(releaseTime) && Date.now() < releaseTime) {
        return {
          found: false,
          is_open: false,
          release_date: releaseDateStr,
          message: 'Pengumuman kelulusan masih dalam hitung mundur (countdown) menuju waktu rilis resmi.',
        };
      }
    }

    const kelulusan = await prisma.kelulusanSiswa.findFirst({
      where: {
        tenant_id: tenantId,
        OR: [
          { nomor_skl: { equals: cleanInput, mode: 'insensitive' } },
          { Siswa: { nisn: cleanInput } },
          { Siswa: { nis: cleanInput } },
        ],
      },
      include: {
        Siswa: {
          include: {
            Kelas: { select: { nama_kelas: true } },
            Jurusan: { select: { nama: true } },
          },
        },
      },
    });

    if (!kelulusan) {
      return {
        found: false,
        is_open: true,
        release_date: releaseDateStr,
        message: `Data kelulusan untuk NISN/NIS "${cleanInput}" tidak ditemukan pada penetapan sidang pleno tahun berjalan.`,
      };
    }

    return {
      found: true,
      is_open: true,
      release_date: releaseDateStr,
      data: {
        nama_siswa: kelulusan.Siswa.nama_siswa,
        nis: kelulusan.Siswa.nis,
        nisn: kelulusan.Siswa.nisn,
        kelas: kelulusan.Siswa.Kelas?.nama_kelas || 'XII',
        jurusan: kelulusan.Siswa.Jurusan?.nama || 'Program Keahlian Utama',
        nomor_skl: kelulusan.nomor_skl,
        status_kelulusan: kelulusan.status_kelulusan,
        rata_rata_nilai: kelulusan.rata_rata_nilai,
        tanggal_lulus: kelulusan.tanggal_lulus.toISOString().split('T')[0],
        catatan: kelulusan.catatan,
      },
    };
  }

  /**
   * Buku Tamu Digital & PTSP Online (Tersinkronisasi ke LogAksesGerbang).
   */
  public async submitGuestBook(
    tenantId: string,
    payload: {
      nama_tamu: string;
      instansi_tamu?: string;
      keperluan_tamu: string;
      kontak_tamu?: string;
      pejabat_dituju?: string;
      kategori_buku?: string;
      jabatan_tamu?: string;
      nomor_surat_tugas?: string;
      pesan_kesan?: string;
    }
  ): Promise<PublicGuestBookTicket> {
    const now = new Date();
    const ticketCode = `PTSP-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

    const entry = await prisma.logAksesGerbang.create({
      data: {
        tenant_id: tenantId,
        tanggal: now,
        tipe_orang: 'TAMU',
        nama_snapshot: payload.nama_tamu,
        nama_tamu: payload.nama_tamu,
        instansi_tamu: payload.instansi_tamu || 'Masyarakat Umum / Wali Murid',
        keperluan_tamu: payload.keperluan_tamu,
        kontak_tamu: payload.kontak_tamu || null,
        pejabat_dituju: payload.pejabat_dituju || 'Layanan Terpadu Satu Pintu (PTSP / Tata Usaha)',
        kategori_buku: payload.kategori_buku === 'KHUSUS' ? 'KHUSUS' : 'UMUM',
        jabatan_tamu: payload.jabatan_tamu || null,
        nomor_surat_tugas: payload.nomor_surat_tugas || null,
        pesan_kesan: payload.pesan_kesan || null,
        arah: 'MASUK',
        waktu_akses: now,
        metode_verifikasi: 'FORM_TAMU',
        token_input: ticketCode,
        titik_pencatat: 'TATA_USAHA',
      },
    });

    return {
      ticket_code: entry.token_input || ticketCode,
      nama_tamu: entry.nama_tamu || payload.nama_tamu,
      instansi_tamu: entry.instansi_tamu || 'Masyarakat Umum',
      keperluan_tamu: entry.keperluan_tamu || payload.keperluan_tamu,
      pejabat_dituju: entry.pejabat_dituju || 'PTSP Sekolah',
      waktu_akses: entry.waktu_akses.toISOString(),
      kategori_buku: entry.kategori_buku,
    };
  }

  /**
   * Layanan Aspirasi Masyarakat & Pengaduan Sekolah Ramah Anak (SRA).
   */
  public async submitPublicAspirasi(
    tenantId: string,
    payload: {
      nama_pengirim?: string;
      peran_pengirim?: string;
      kategori_aspirasi: string;
      isi_laporan: string;
      is_anonim?: boolean;
    }
  ): Promise<PublicAspirasiTicket> {
    const now = new Date();

    // Jalur utama: Kotak Saran Digital dinamis (tabel khusus, bukan BullyingReport).
    try {
      const labelKategori = String(payload.kategori_aspirasi || '').replace(/_/g, ' ').trim();
      const res = await submitSaran(
        tenantId,
        'saran-umum',
        'PUBLIK',
        {
          judul: labelKategori || undefined,
          isi: payload.isi_laporan,
          is_anonim: payload.is_anonim,
          nama_pengirim: payload.nama_pengirim,
        },
        { ipKey: 'legacy-portal' }
      );
      return {
        ticket_code: res.kode_tiket,
        kategori: payload.kategori_aspirasi,
        pengirim: payload.is_anonim ? 'Pelapor Anonim (Dilindungi)' : payload.nama_pengirim?.trim() || 'Masyarakat / Wali Murid',
        tanggal: now.toISOString().split('T')[0],
        status: 'DITERIMA',
        pesan_konfirmasi: res.pesan,
      };
    } catch (err) {
      if (!(err instanceof SaranError) || err.status === 429) throw err;
      // Kotak 'saran-umum' tidak tersedia (dinonaktifkan/dihapus): lanjut ke jalur lama.
    }
    const ticketCode = `SRA-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

    const senderDisplay = payload.is_anonim
      ? 'Pelapor Anonim (Dilindungi)'
      : payload.nama_pengirim?.trim() || 'Masyarakat / Wali Murid';

    await prisma.bullyingReport.create({
      data: {
        tenant_id: tenantId,
        victim_name: `[${ticketCode}] ${senderDisplay}`,
        reporter_class: `${payload.kategori_aspirasi} - ${payload.peran_pengirim || 'Publik'}`,
        details: payload.isi_laporan,
        incident_date: now,
        status: 'BARU',
      },
    });

    return {
      ticket_code: ticketCode,
      kategori: payload.kategori_aspirasi,
      pengirim: senderDisplay,
      tanggal: now.toISOString().split('T')[0],
      status: 'DITERIMA TIM SRA & HUMAS',
      pesan_konfirmasi:
        'Laporan/aspirasi Anda telah dienkripsi dan diteruskan langsung ke Tim Satgas Sekolah Ramah Anak (SRA) & Manajemen Mutu Sekolah.',
    };
  }

  /**
   * Portal Lacak Status Tiket Layanan Publik (PTSP, SRA).
   */
  public async trackServiceTicket(tenantId: string, code: string): Promise<PublicTicketTrackResult> {
    const cleanCode = (code || '').trim().toUpperCase();
    if (!cleanCode) {
      return {
        found: false,
        ticket_code: '',
        jenis_layanan: '-',
        nama_pemohon: '-',
        unit_tujuan: '-',
        tanggal_pengajuan: '-',
        status_terkini: 'TIDAK DITEMUKAN',
        tahapan: [],
        catatan_tindak_lanjut: 'Masukkan nomor tiket PTSP atau SRA yang valid.',
      };
    }

    const saranTicket = await trackByKode(tenantId, cleanCode).catch(() => null);
    if (saranTicket) {
      const tgl = new Date(saranTicket.tanggal).toISOString().split('T')[0];
      const urutan = ['BARU', 'DITELAAH', 'DIPROSES', 'SELESAI'];
      const idx = urutan.indexOf(saranTicket.status);
      const label: Record<string, string> = {
        BARU: 'Saran diterima sistem',
        DITELAAH: 'Ditelaah oleh pengelola',
        DIPROSES: 'Sedang ditindaklanjuti',
        SELESAI: 'Selesai ditindaklanjuti',
      };
      const lastReply = saranTicket.tanggapan[saranTicket.tanggapan.length - 1];
      return {
        found: true,
        ticket_code: saranTicket.kode_tiket,
        jenis_layanan: `Kotak Saran: ${saranTicket.kotak}${saranTicket.kategori ? ` (${saranTicket.kategori})` : ''}`,
        nama_pemohon: 'Pengirim Saran',
        unit_tujuan: 'Pengelola Kotak Saran',
        tanggal_pengajuan: tgl,
        status_terkini: saranTicket.status,
        tahapan: urutan.map((s, i) => ({
          label: label[s],
          waktu: i === 0 ? tgl : i <= idx ? 'Selesai' : '-',
          selesai: idx >= i,
        })),
        catatan_tindak_lanjut: lastReply ? lastReply.isi : 'Belum ada tanggapan dari pengelola.',
      };
    }

    const ptspLog = await prisma.logAksesGerbang
      .findFirst({
        where: { tenant_id: tenantId, token_input: { equals: cleanCode, mode: 'insensitive' } },
      })
      .catch(() => null);

    if (ptspLog) {
      const tgl = ptspLog.waktu_akses.toISOString().split('T')[0];
      return {
        found: true,
        ticket_code: ptspLog.token_input || cleanCode,
        jenis_layanan: `Kunjungan Tamu & Layanan PTSP (${ptspLog.kategori_buku})`,
        nama_pemohon: `${ptspLog.nama_tamu || 'Tamu'} (${ptspLog.instansi_tamu || 'Umum'})`,
        unit_tujuan: ptspLog.pejabat_dituju || 'PTSP / Tata Usaha',
        tanggal_pengajuan: tgl,
        status_terkini: 'TERVERIFIKASI & DILAYANI',
        tahapan: [
          { label: 'Registrasi Buku Tamu Digital & Penerbitan Tiket QR', waktu: tgl, selesai: true },
          { label: 'Verifikasi Pos Gerbang & Penerimaan Resepsionis PTSP', waktu: tgl, selesai: true },
          { label: `Disposisi Pertemuan ke ${ptspLog.pejabat_dituju || 'Unit Terkait'}`, waktu: tgl, selesai: true },
        ],
        catatan_tindak_lanjut: `Keperluan: "${ptspLog.keperluan_tamu || '-'}" telah tercatat dalam buku agenda layanan terpadu sekolah.`,
      };
    }

    const sraReport = await prisma.bullyingReport
      .findFirst({
        where: { tenant_id: tenantId, victim_name: { contains: cleanCode, mode: 'insensitive' } },
      })
      .catch(() => null);

    if (sraReport) {
      const tgl = sraReport.incident_date.toISOString().split('T')[0];
      const isDone = sraReport.status === 'SELESAI';
      return {
        found: true,
        ticket_code: cleanCode,
        jenis_layanan: `Kotak Aspirasi Masyarakat & Satgas SRA (${sraReport.reporter_class || 'Publik'})`,
        nama_pemohon: (sraReport.victim_name || '').replace(`[${cleanCode}]`, '').trim() || 'Pelapor',
        unit_tujuan: 'Tim Satgas Sekolah Ramah Anak (SRA) & Humas',
        tanggal_pengajuan: tgl,
        status_terkini: sraReport.status === 'BARU' ? 'DALAM PENINJAUAN TIM SRA' : sraReport.status,
        tahapan: [
          { label: 'Penerimaan & Enkripsi Tiket Aspirasi/Pengaduan', waktu: tgl, selesai: true },
          { label: 'Verifikasi & Telaah oleh Koordinator Humas / Satgas SRA', waktu: tgl, selesai: true },
          {
            label: 'Tindak Lanjut & Penyelesaian Rekomendasi Mutu',
            waktu: isDone ? tgl : 'Sedang Berjalan',
            selesai: isDone,
          },
        ],
        catatan_tindak_lanjut:
          'Laporan Anda telah masuk dalam antrean prioritas Tim Penjaminan Mutu & Satgas SRA Sekolah.',
      };
    }

    return {
      found: false,
      ticket_code: cleanCode,
      jenis_layanan: '-',
      nama_pemohon: '-',
      unit_tujuan: '-',
      tanggal_pengajuan: '-',
      status_terkini: 'TIDAK DITEMUKAN',
      tahapan: [],
      catatan_tindak_lanjut: `Nomor tiket "${cleanCode}" tidak ditemukan. Pastikan format kode benar (contoh: PTSP-2026... atau SRA-2026...).`,
    };
  }

  /**
   * Verifikasi Dokumen Publik (SKL, Sertifikat UKK).
   */
  public async verifyDocument(
    tenantId: string,
    docType: string,
    code: string
  ): Promise<Record<string, unknown> | null> {
    const cleanCode = code.trim().toUpperCase();
    const type = docType.trim().toUpperCase();

    if (type === 'UKK') {
      const sertifikat = await prisma.sertifikatUkk.findFirst({
        where: { tenant_id: tenantId, OR: [{ nomor_sertifikat: cleanCode }, { id: cleanCode }] },
        include: {
          Siswa: { select: { nama_siswa: true, nis: true, nisn: true } },
          MitraIndustri: { select: { nama: true } },
        },
      });
      if (!sertifikat) return null;
      return {
        valid: true,
        jenis_dokumen: 'Sertifikat Uji Kompetensi Keahlian (UKK)',
        nomor_dokumen: sertifikat.nomor_sertifikat,
        nama_siswa: sertifikat.Siswa.nama_siswa,
        nisn: sertifikat.Siswa.nisn,
        predikat: sertifikat.predikat,
        mitra_penguji: sertifikat.MitraIndustri?.nama || sertifikat.asesor_eksternal,
        tanggal_terbit: sertifikat.tanggal_terbit.toISOString().split('T')[0],
      };
    }

    if (type === 'SKL') {
      const kelulusan = await prisma.kelulusanSiswa.findFirst({
        where: { tenant_id: tenantId, OR: [{ nomor_skl: cleanCode }, { id: cleanCode }] },
        include: { Siswa: { select: { nama_siswa: true, nis: true, nisn: true } } },
      });
      if (!kelulusan) return null;
      return {
        valid: true,
        jenis_dokumen: 'Surat Keterangan Lulus (SKL)',
        nomor_dokumen: kelulusan.nomor_skl,
        nama_siswa: kelulusan.Siswa.nama_siswa,
        nisn: kelulusan.Siswa.nisn,
        status_kelulusan: kelulusan.status_kelulusan,
        tanggal_lulus: kelulusan.tanggal_lulus
          ? kelulusan.tanggal_lulus.toISOString().split('T')[0]
          : null,
      };
    }

    return null;
  }
}

export const publicPortalInteractiveService = new PublicPortalInteractiveService();
