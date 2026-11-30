import { ChatbotContext } from './chatbot-context';
import { chatbotSessionManager } from './session-state-manager';
import { GuruProfileHandler } from '../handlers/guru/guru-profile.handler';
import { GuruJadwalHandler } from '../handlers/guru/guru-jadwal.handler';
import { GuruSupervisiHandler } from '../handlers/guru/guru-supervisi.handler';
import { GuruPresensiHandler } from '../handlers/guru/guru-presensi.handler';
import { GuruWalikelasHandler } from '../handlers/guru/guru-walikelas.handler';
import { SiswaHandler } from '../handlers/siswa/siswa.handler';
import { OrtuHandler } from '../handlers/ortu/ortu.handler';
import { RoleSelectorHandler } from '../handlers/common/role-selector.handler';
import { QuickLoginHandler } from '../handlers/common/quick-login.handler';
import { GuruPiketHandler } from '../handlers/guru/guru-piket.handler';
import { GuruPengawasCbtHandler, CBT_PENGAWAS_FLOW_ID } from '../handlers/guru/guru-pengawas-cbt.handler';
import { formatGuruMenu } from '../../services/wa-chatbot-commands';

export class ChatbotRouter {
  static async route(ctx: ChatbotContext): Promise<string> {
    const { cleanJid, messageText, guru, siswa, ortu, activeCount, activeRole, roles, commandUpper } = ctx;

    // 0. Quick Login (Pintasan 6 untuk Guru, 7 untuk Siswa / command LOGIN)
    if (commandUpper === 'LOGIN' || commandUpper === 'QUICK LOGIN' ||
        (commandUpper === '6' && activeRole === 'G') ||
        (commandUpper === '7' && activeRole === 'S')) {
      return QuickLoginHandler.handleQuickLogin(ctx);
    }

    // 0b. Global Intent Matcher: Tarik Guru JP Command & Posisi Guru
    const upperMsg = (messageText || '').toUpperCase();
    if (
      upperMsg.includes('TARIK GURU') || 
      upperMsg.includes('TARIKGURU') || 
      upperMsg.includes('TARIK JP') || 
      upperMsg.includes('TARIK JADWAL') || 
      upperMsg.startsWith('!TARIKGURU')
    ) {
      return GuruJadwalHandler.handleTarikGuruJP(ctx);
    }

    if (
      upperMsg.includes('POSISI GURU') || 
      upperMsg.startsWith('POSISI ') || 
      upperMsg === 'POSISI' ||
      upperMsg === 'CEK POSISI'
    ) {
      return GuruJadwalHandler.handlePosisiGuru(ctx);
    }

    if (
      upperMsg.includes('IZIN KELUAR') ||
      upperMsg.includes('SISWA IZIN') ||
      upperMsg.includes('PIKET IZIN') ||
      upperMsg.includes('IZIN PIKET')
    ) {
      return GuruPiketHandler.handleSiswaIzinKeluar(ctx);
    }

    // 1. Cek Sesi Dialog FSM yang Sedang Aktif
    const pendingSession = chatbotSessionManager.get(cleanJid);

    if (pendingSession) {
      if (chatbotSessionManager.isCancellation(messageText)) {
        chatbotSessionManager.delete(cleanJid);
        return (
          `🚫 *Pengubahan Dibatalkan.*\n\n` +
          `💡 Ketik *5* untuk Profil Pribadi atau *[0]* untuk Menu Utama.`
        );
      }

      if (pendingSession.flowId === 'GURU_EDIT_PROFILE') {
        if (pendingSession.step === 'AWAITING_NEW_NIP' && guru) {
          return GuruProfileHandler.processUpdateNip(guru, messageText.trim(), cleanJid);
        }
        if (pendingSession.step === 'AWAITING_NEW_EMAIL' && guru) {
          return GuruProfileHandler.processUpdateEmail(guru, messageText.trim(), cleanJid);
        }
      }

      if (pendingSession.flowId === 'ORTU_SUBMIT_LEAVE') {
        return OrtuHandler.processSubmitLeave(ctx, pendingSession);
      }

      if (pendingSession.flowId === 'WALIKELAS_UPDATE_HP_SISWA') {
        return GuruWalikelasHandler.processUpdateHpSiswa(ctx, pendingSession);
      }

      if (pendingSession.flowId === 'WALIKELAS_UPDATE_HP_ORTU') {
        return GuruWalikelasHandler.processUpdateHpOrtu(ctx, pendingSession);
      }

      if (pendingSession.flowId === 'PETUGAS_UPDATE_STATUS') {
        return SiswaHandler.processPetugasUpdateStatus(ctx, pendingSession);
      }

      if (pendingSession.flowId === 'SISWA_UPDATE_PHYSICAL') {
        return SiswaHandler.processUpdatePhysical(ctx, pendingSession);
      }

      if (pendingSession.flowId === CBT_PENGAWAS_FLOW_ID && guru) {
        return GuruPengawasCbtHandler.processPendingSession(ctx, pendingSession);
      }
    }

    // 2. Routing Persona Guru
    if (activeRole === 'G' && guru) {
      return this.routeGuru(ctx);
    }

    // 3. Routing Persona Siswa
    if (activeRole === 'S' && siswa) {
      return SiswaHandler.handleCommand(ctx);
    }

    // 4. Routing Persona Orang Tua
    if (activeRole === 'O' && ortu) {
      return OrtuHandler.handleCommand(ctx);
    }

    // 5. Guest / Unregistered User (Silent Mode: Jangan membalas pesan nomor luar/publik)
    if (activeCount === 0) {
      return '';
    }

    // 6. Multi-Role Menu Fallback
    const nama = guru?.nama_guru ?? siswa?.nama_siswa ?? ortu?.nama ?? 'Pengguna';
    return RoleSelectorHandler.formatMultiRole(nama, roles);
  }

  private static async routeGuru(ctx: ChatbotContext): Promise<string> {
    const choice = ctx.commandUpper;

    // Check for MENU / 0 / RESET / HELP first before free text matcher
    if (
      choice === '' ||
      choice === '0' ||
      choice === 'MENU' ||
      choice === 'MENU UTAMA' ||
      choice === 'BOT' ||
      choice === 'HELP' ||
      choice === 'UTAMA' ||
      choice === 'KEMBALI'
    ) {
      return formatGuruMenu(ctx.guru.nama_guru);
    }

    // [10] Pengawas Ujian CBT & sub-menu (101-106)
    if (choice === '10' || choice === 'PENGAWAS' || choice === 'CBT') {
      return GuruPengawasCbtHandler.handleSubMenu(ctx);
    }
    if (choice === '101') return GuruPengawasCbtHandler.handleLihatTokenHariIni(ctx);
    if (choice === '102') return GuruPengawasCbtHandler.handlePromptAktifkan(ctx);
    if (choice === '103') return GuruPengawasCbtHandler.handlePromptSelesaikan(ctx);
    if (choice === '104') return GuruPengawasCbtHandler.handleStatusSiswa(ctx);
    if (choice === '105') return GuruPengawasCbtHandler.handlePromptBukaBlokir(ctx);
    if (choice === '106') return GuruPengawasCbtHandler.handlePromptResetSiswa(ctx);

    // [1] Jadwal KBM → masuk sub-menu
    if (choice === '1') return GuruJadwalHandler.handleJadwalKBMMenu(ctx);

    // Sub-menu Jadwal KBM
    if (choice === '11') return GuruJadwalHandler.handleJadwalHariIni(ctx);
    if (choice === '12') return GuruJadwalHandler.handleJadwalMingguan(ctx);
    if (choice === '13' || (choice.startsWith('13') && choice.length > 2)) {
      return GuruJadwalHandler.handleJadwalGuruLain(ctx);
    }
    if (choice === '14' || (choice.startsWith('14') && choice.length > 2)) {
      return GuruJadwalHandler.handleJadwalKelas(ctx);
    }
    if (choice === '15' || (choice.startsWith('15') && choice.length > 2)) {
      return GuruJadwalHandler.handlePosisiGuru(ctx);
    }

    // Menu utama & sub-menu berawalan angka (2x, 3x, 4x, 5x, 6, 7x, 8x, 9x)
    if (choice === '2' || choice.startsWith('2')) return GuruPresensiHandler.handlePresensi(ctx);
    if (choice === '3' || choice.startsWith('3')) return GuruWalikelasHandler.handleDaftarWaliKelas(ctx);
    if (choice === '4') return GuruSupervisiHandler.handleSupervisi(ctx);
    if (choice === '5') return GuruProfileHandler.handleViewProfile(ctx);
    if (choice === '6') return QuickLoginHandler.handleQuickLogin(ctx);
    if (choice === '7' || choice.startsWith('7')) return GuruJadwalHandler.handleTarikGuruJP(ctx);
    if (choice === '8' || choice.startsWith('8')) return GuruJadwalHandler.handlePosisiGuru(ctx);
    if (choice === '9' || choice.startsWith('9')) return GuruPiketHandler.handleSiswaIzinKeluar(ctx);

    if (choice.startsWith('51') || choice.startsWith('41')) return GuruProfileHandler.handleEditNip(ctx);
    if (choice.startsWith('52') || choice.startsWith('42')) return GuruProfileHandler.handleEditEmail(ctx);

    // Pesan teks bebas — HANYA jika bukan input murni angka (seperti 3606, 3601, dll)
    const isPureNumeric = /^\d+$/.test(choice);
    if (!isPureNumeric && choice.length >= 2) {
      const isKnownCommand = ['LOGIN','QUICK LOGIN','TARIK GURU','TARIKGURU','TARIK JP','TARIK JADWAL','POSISI','IZIN','PIKET','MENU'].some(c => choice.includes(c));
      if (!isKnownCommand) {
        // Coba jadwal kelas dulu jika input mirip nama kelas (ada huruf + angka/romawi)
        const looksLikeKelas = /[XIVLCD]{1,3}\s|kelas|IPA|IPS|TKJ|RPL|AK|MM|TKR/i.test(ctx.messageText || '');
        if (looksLikeKelas) {
          return GuruJadwalHandler.handleJadwalKelas(ctx);
        }
        return GuruJadwalHandler.handleJadwalGuruLain(ctx);
      }
    }

    return formatGuruMenu(ctx.guru.nama_guru);
  }
}
