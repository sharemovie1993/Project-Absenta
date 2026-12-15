import fs from 'fs';
import path from 'path';
import { prisma } from '@/utils/prisma';
import { publicPortalService } from '@/modules/public-portal/services/public-portal.service';
import { whatsappService } from '@/modules/whatsapp/services/whatsapp.service';
import { waGatewayService } from '@/services/wa-gateway.service';
import { appLogger } from '@/utils/app-logger';
import { storageService } from '@/infra/storage/storage.service';

const ALLOWED_BROCHURE_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

function normalizeIndoPhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

function buildExpoMainMenuMessage(namaPengunjung: string, standName: string, schoolName: string): string {
  return [
    `Halo Kak *${namaPengunjung}*! 👋`,
    `Terima kasih sudah berkunjung ke *Stand ${standName}* pada acara *Expo ${schoolName}* hari ini.`,
    ``,
    `Untuk membantu kami menjadi lebih baik, silakan balas dengan *angka* menu berikut:`,
    ``,
    `*1.* ⭐ Beri Penilaian Stand (Rating 1–5)`,
    `*2.* ✍️ Kirim Kritik, Saran, atau Kesan`,
    `*3.* 🎓 Tertarik Info Pendaftaran / Profil Jurusan`,
    `*4.* 📄 Minta Brosur / Portofolio Jurusan`,
    `*5.* 📸 Ambil Foto Selfie Saya di Stand`,
    `*0.* ✅ Selesai`,
    ``,
    `_(Cukup balas dengan mengetik angka *1*–*5* ya, Kak!)_`,
  ].join('\n');
}

export class ExpoService {
  /**
   * Mengambil info publik stand jurusan untuk halaman landing QR tanpa login.
   */
  static async getPublicStandInfo(tenantIdentifier: string, jurusanKey: string) {
    const tenant = await publicPortalService.resolveTenant(tenantIdentifier);
    if (!tenant) {
      throw new Error('Sekolah tidak ditemukan.');
    }

    const sekolah = await prisma.sekolah.findFirst({
      where: { tenant_id: tenant.id },
      select: { nama: true, logo_url: true, kota: true, website: true },
    });

    const isAllStand = jurusanKey === 'umum' || jurusanKey === 'all';
    const jurusan = isAllStand
      ? null
      : await prisma.jurusan.findFirst({
          where: {
            tenant_id: tenant.id,
            OR: [
              { id: jurusanKey },
              { kode: { equals: jurusanKey, mode: 'insensitive' } },
              { singkatan: { equals: jurusanKey, mode: 'insensitive' } },
            ],
          },
          select: {
            id: true,
            nama: true,
            kode: true,
            singkatan: true,
            warna: true,
            logo_url: true,
          },
        });

    if (!isAllStand && !jurusan) {
      throw new Error('Stand jurusan tidak ditemukan.');
    }

    const standName = jurusan
      ? jurusan.singkatan
        ? `${jurusan.nama} (${jurusan.singkatan})`
        : jurusan.nama
      : 'Stand Utama Expo Sekolah';

    return {
      tenant_slug: tenant.subdomain || tenantIdentifier,
      nama_sekolah: sekolah?.nama || tenant.subdomain || 'Sekolah',
      logo_sekolah: sekolah?.logo_url || null,
      kota: sekolah?.kota || null,
      jurusan_id: jurusan?.id || null,
      stand_name: standName,
      jurusan,
    };
  }

  /**
   * Menerima pendaftaran tamu expo dari QR stand dan langsung mengirim WA sambutan + menu feedback.
   */
  static async submitPublicGuest(
    tenantIdentifier: string,
    payload: {
      jurusan_key?: string;
      jurusan_id?: string | null;
      stand_name?: string;
      nama_pengunjung: string;
      no_hp: string;
      asal_instansi?: string | null;
      selfie_base64?: string | null;
      selfie_wa_base64?: string | null;
      selfie_file?: { buffer: Buffer; filename: string; mimetype: string } | null;
    }
  ) {
    const tenant = await publicPortalService.resolveTenant(tenantIdentifier);
    if (!tenant) {
      throw new Error('Sekolah tidak ditemukan.');
    }

    const nama = String(payload.nama_pengunjung || '').trim().slice(0, 100);
    const normalizedPhone = normalizeIndoPhone(payload.no_hp);
    const asalInstansiClean = payload.asal_instansi
      ? String(payload.asal_instansi).trim().slice(0, 120) || null
      : null;
    if (nama.length < 2) {
      throw new Error('Nama pengunjung minimal 2 karakter.');
    }
    if (normalizedPhone.length < 10 || normalizedPhone.length > 16) {
      throw new Error('Nomor WhatsApp tidak valid. Gunakan format 08xxx atau 628xxx.');
    }

    const sekolah = await prisma.sekolah.findFirst({
      where: { tenant_id: tenant.id },
      select: { nama: true },
    });
    const schoolName = sekolah?.nama || tenant.subdomain || 'Sekolah';

    let resolvedJurusanId: string | null = payload.jurusan_id || null;
    let resolvedStandName = String(payload.stand_name || '').trim();

    if (!resolvedJurusanId && payload.jurusan_key && payload.jurusan_key !== 'umum') {
      const jur = await prisma.jurusan.findFirst({
        where: {
          tenant_id: tenant.id,
          OR: [
            { id: payload.jurusan_key },
            { kode: { equals: payload.jurusan_key, mode: 'insensitive' } },
            { singkatan: { equals: payload.jurusan_key, mode: 'insensitive' } },
          ],
        },
        select: { id: true, nama: true, singkatan: true },
      });
      if (jur) {
        resolvedJurusanId = jur.id;
        if (!resolvedStandName) {
          resolvedStandName = jur.singkatan ? `${jur.nama} (${jur.singkatan})` : jur.nama;
        }
      }
    }

    if (!resolvedStandName) {
      resolvedStandName = 'Stand Utama Expo';
    }

    // Proteksi double-submit dalam 30 detik terakhir untuk nomor & stand yang sama
    const recentDuplicate = await prisma.expoGuest.findFirst({
      where: {
        tenant_id: tenant.id,
        no_hp: normalizedPhone,
        jurusan_id: resolvedJurusanId,
        created_at: { gte: new Date(Date.now() - 30 * 1000) },
      },
      orderBy: { created_at: 'desc' },
    });
    if (recentDuplicate) {
      return {
        id: recentDuplicate.id,
        nama_pengunjung: recentDuplicate.nama_pengunjung,
        stand_name: recentDuplicate.stand_name,
        photo_url: recentDuplicate.photo_url,
        welcome_sent: recentDuplicate.welcome_sent,
      };
    }

    let photoUrl: string | null = null;
    let selfieWaBase64: string | null = null;
    let selfieWaMime = 'image/jpeg';

    if (payload.selfie_file && payload.selfie_file.buffer.length > 0) {
      const origMime = String(payload.selfie_file.mimetype || 'image/jpeg').toLowerCase();
      if (!origMime.startsWith('image/')) {
        throw new Error('Format foto selfie harus berupa gambar.');
      }
      if (payload.selfie_file.buffer.length > 15 * 1024 * 1024) {
        throw new Error('Ukuran foto selfie maksimal 15 MB.');
      }
      const extFromName = path.extname(payload.selfie_file.filename || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      const ext =
        extFromName ||
        (origMime === 'image/png' ? 'png' : origMime === 'image/webp' ? 'webp' : 'jpg');
      const rand = Math.random().toString(36).slice(2, 8);
      const relPath = `uploads/expo-selfies/${tenant.id}_${Date.now()}_${rand}.${ext}`;
      await storageService.uploadBuffer(relPath, payload.selfie_file.buffer, { contentType: origMime });
      photoUrl = relPath;

      // Gunakan versi ringan untuk WA bila disediakan, atau fallback ke buffer asli jika <= 3 MB
      if (payload.selfie_wa_base64 && String(payload.selfie_wa_base64).trim()) {
        const waRaw = String(payload.selfie_wa_base64).trim();
        const waMatch = waRaw.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
        if (waMatch) {
          selfieWaMime = waMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : waMatch[1].toLowerCase();
          selfieWaBase64 = waMatch[2].replace(/\s/g, '');
        } else {
          selfieWaBase64 = waRaw.replace(/\s/g, '');
        }
      } else if (payload.selfie_file.buffer.length <= 3 * 1024 * 1024) {
        selfieWaBase64 = payload.selfie_file.buffer.toString('base64');
        selfieWaMime = origMime;
      }
    } else if (payload.selfie_base64 && String(payload.selfie_base64).trim()) {
      const raw = String(payload.selfie_base64).trim();
      const match = raw.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
      let selfieBase64Clean: string;
      if (match) {
        selfieWaMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
        selfieBase64Clean = match[2].replace(/\s/g, '');
      } else {
        selfieBase64Clean = raw.replace(/\s/g, '');
      }

      const selfieBuffer = Buffer.from(selfieBase64Clean, 'base64');
      if (selfieBuffer.length > 0) {
        if (selfieBuffer.length > 15 * 1024 * 1024) {
          throw new Error('Ukuran foto selfie maksimal 15 MB.');
        }
        const ext = selfieWaMime === 'image/png' ? 'png' : selfieWaMime === 'image/webp' ? 'webp' : 'jpg';
        const rand = Math.random().toString(36).slice(2, 8);
        const relPath = `uploads/expo-selfies/${tenant.id}_${Date.now()}_${rand}.${ext}`;
        await storageService.uploadBuffer(relPath, selfieBuffer, { contentType: selfieWaMime });
        photoUrl = relPath;
        selfieWaBase64 = selfieBase64Clean;
      }
    }

    const guest = await prisma.expoGuest.create({
      data: {
        tenant_id: tenant.id,
        jurusan_id: resolvedJurusanId,
        stand_name: resolvedStandName,
        nama_pengunjung: nama,
        no_hp: normalizedPhone,
        asal_instansi: asalInstansiClean,
        photo_url: photoUrl,
        chatbot_state: 'MAIN_MENU',
        last_interaction_at: new Date(),
      },
    });

    // Kirim WA sambutan + menu feedback secara langsung (sertakan foto selfie bila ada)
    const welcomeText = buildExpoMainMenuMessage(nama, resolvedStandName, schoolName);
    let welcomeSent = false;
    try {
      if (selfieWaBase64) {
        try {
          welcomeSent = Boolean(
            await waGatewayService.sendImage(tenant.id, normalizedPhone, selfieWaBase64, welcomeText, selfieWaMime)
          );
        } catch (imgErr) {
          appLogger.warn({ err: imgErr, guestId: guest.id }, '[ExpoGuest] Gagal kirim WA selfie, fallback ke teks');
        }
      }
      if (!welcomeSent) {
        welcomeSent = Boolean(await whatsappService.sendTextMessage(tenant.id, normalizedPhone, welcomeText));
      }
      if (welcomeSent) {
        await prisma.expoGuest.update({
          where: { id: guest.id },
          data: { welcome_sent: true },
        });
      }
    } catch (waErr) {
      appLogger.warn({ err: waErr, guestId: guest.id }, '[ExpoGuest] Gagal mengirim WA sambutan');
    }

    return {
      id: guest.id,
      nama_pengunjung: guest.nama_pengunjung,
      stand_name: guest.stand_name,
      photo_url: guest.photo_url,
      welcome_sent: welcomeSent,
    };
  }

  /**
   * Handler interaktif WA Chatbot untuk sesi tamu Expo yang sedang aktif (24 jam terakhir).
   * Mengembalikan null jika pengirim tidak memiliki sesi tamu Expo aktif.
   */
  static async handleIncomingChatbotMessage(
    senderPhone: string,
    messageText: string,
    tenantId?: string | null
  ): Promise<string | null> {
    const cleanDigits = String(senderPhone || '').replace(/\D/g, '');
    if (cleanDigits.length < 8) return null;
    const suffix = cleanDigits.slice(-9);
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const guest = await prisma.expoGuest.findFirst({
      where: {
        ...(tenantId ? { tenant_id: tenantId } : {}),
        no_hp: { endsWith: suffix },
        chatbot_state: { not: 'COMPLETED' },
        last_interaction_at: { gte: cutoff },
      },
      orderBy: { last_interaction_at: 'desc' },
      include: {
        Tenant: { select: { id: true, name: true, subdomain: true } },
        Jurusan: {
          select: {
            nama: true,
            singkatan: true,
            brochure_url: true,
            brochure_filename: true,
            brochure_mime: true,
          },
        },
      },
    });

    if (!guest) return null;

    const input = String(messageText || '').trim();
    const upper = input.toUpperCase();
    const sekolah = await prisma.sekolah.findFirst({
      where: { tenant_id: guest.tenant_id },
      select: { nama: true, website: true },
    });
    const schoolName = sekolah?.nama || guest.Tenant.name;

    // Izinkan keluar dari sesi Expo jika mengetik SELESAI / BATAL (atau 0 di MAIN_MENU)
    if (upper === 'SELESAI' || upper === 'BATAL' || (upper === '0' && guest.chatbot_state !== 'AWAIT_BROCHURE')) {
      await prisma.expoGuest.update({
        where: { id: guest.id },
        data: { chatbot_state: 'COMPLETED', last_interaction_at: new Date() },
      });
      return `Terima kasih banyak Kak *${guest.nama_pengunjung}* atas kunjungannya di *Stand ${guest.stand_name}* (${schoolName})! Semoga harinya menyenangkan 🙏✨`;
    }

    if (guest.chatbot_state === 'AWAIT_RATING') {
      const ratingNum = parseInt(input, 10);
      if (isNaN(ratingNum) || ratingNum < 1 || ratingNum > 5 || String(ratingNum) !== input) {
        return `Mohon balas dengan angka *1* sampai *5* ya Kak ⭐ (1 = Kurang, 5 = Sangat Keren).\nKetik *0* jika ingin selesai.`;
      }
      await prisma.expoGuest.update({
        where: { id: guest.id },
        data: {
          rating: ratingNum,
          chatbot_state: 'MAIN_MENU',
          last_interaction_at: new Date(),
        },
      });
      const stars = '⭐'.repeat(ratingNum);
      return [
        `Terima kasih Kak *${guest.nama_pengunjung}* atas penilaiannya: ${stars} (*${ratingNum}/5*)!`,
        ``,
        `Apakah ada hal lain yang ingin disampaikan?`,
        `*2.* ✍️ Kirim Kritik, Saran, atau Kesan`,
        `*3.* 🎓 Tertarik Info Pendaftaran / Profil Jurusan`,
        `*4.* 📄 Minta Brosur / Portofolio Jurusan`,
        `*0.* ✅ Selesai`,
      ].join('\n');
    }

    if (guest.chatbot_state === 'AWAIT_FEEDBACK') {
      if (input.length < 2) {
        return `Silakan ketik pesan kesan atau saran Kakak (minimal 2 karakter), atau ketik *0* untuk selesai.`;
      }
      const combinedFeedback = guest.feedback_text ? `${guest.feedback_text}\n• ${input}` : input;
      await prisma.expoGuest.update({
        where: { id: guest.id },
        data: {
          feedback_text: combinedFeedback,
          chatbot_state: 'MAIN_MENU',
          last_interaction_at: new Date(),
        },
      });
      return [
        `Terima kasih banyak atas masukannya, Kak *${guest.nama_pengunjung}*! 🙏 Catatan Kakak sudah kami simpan untuk evaluasi *Stand ${guest.stand_name}*.`,
        ``,
        `Masih ada lagi?`,
        `*1.* ⭐ Beri Penilaian Stand (Rating 1–5)`,
        `*3.* 🎓 Tertarik Info Pendaftaran / Profil Jurusan`,
        `*4.* 📄 Minta Brosur / Portofolio Jurusan`,
        `*0.* ✅ Selesai`,
      ].join('\n');
    }

    if (guest.chatbot_state === 'AWAIT_BROCHURE') {
      if (upper === '0' || upper === 'MENU' || upper === 'KEMBALI') {
        await prisma.expoGuest.update({
          where: { id: guest.id },
          data: { chatbot_state: 'MAIN_MENU', last_interaction_at: new Date() },
        });
        return buildExpoMainMenuMessage(guest.nama_pengunjung, guest.stand_name, schoolName);
      }

      const brochures = await this.getStandBrochuresForGuest(guest.tenant_id, guest.jurusan_id, guest.Jurusan);
      if (brochures.length === 0) {
        await prisma.expoGuest.update({
          where: { id: guest.id },
          data: { chatbot_state: 'MAIN_MENU', last_interaction_at: new Date() },
        });
        return `Maaf Kak, brosur untuk *${guest.stand_name}* belum tersedia. Ketik *MENU* untuk melihat pilihan lainnya.`;
      }

      if (upper === '9' || upper === 'SEMUA' || upper === 'ALL') {
        let sentCount = 0;
        for (const b of brochures) {
          const ok = await this.sendSingleBrochureWa(guest.tenant_id, guest.no_hp, b, schoolName, guest.stand_name);
          if (ok) sentCount++;
        }
        await prisma.expoGuest.update({
          where: { id: guest.id },
          data: { chatbot_state: 'MAIN_MENU', last_interaction_at: new Date() },
        });
        return [
          `✅ Sebanyak *${sentCount} brosur* untuk *${guest.stand_name}* sudah kami kirimkan ke chat ini ya Kak *${guest.nama_pengunjung}*!`,
          ``,
          `Silakan pilih menu lain atau balas *0* untuk selesai:`,
          `*1.* ⭐ Rating Stand  |  *2.* ✍️ Saran  |  *3.* 🎓 Info PPDB  |  *0.* ✅ Selesai`,
        ].join('\n');
      }

      const choiceNum = parseInt(input, 10);
      if (!isNaN(choiceNum) && String(choiceNum) === input && choiceNum >= 1 && choiceNum <= brochures.length) {
        const chosen = brochures[choiceNum - 1];
        const ok = await this.sendSingleBrochureWa(guest.tenant_id, guest.no_hp, chosen, schoolName, guest.stand_name);
        await prisma.expoGuest.update({
          where: { id: guest.id },
          data: { last_interaction_at: new Date() },
        });
        const listLines = brochures.map((b, i) => `*${i + 1}.* ${b.title}`);
        return [
          ok
            ? `✅ Brosur *${chosen.title}* baru saja kami kirimkan ya Kak *${guest.nama_pengunjung}*!`
            : `⚠️ Maaf, terjadi kendala saat mengirim *${chosen.title}*.`,
          ``,
          `Ingin minta brosur lain? Balas nomornya:`,
          ...listLines,
          `*9.* 📦 Kirim Semua Brosur`,
          `*0.* ↩️ Kembali ke Menu Utama`,
        ].join('\n');
      }

      const listLines = brochures.map((b, i) => `*${i + 1}.* ${b.title}`);
      return [
        `Mohon balas dengan angka *1*–*${brochures.length}* untuk memilih brosur ya Kak:`,
        ...listLines,
        `*9.* 📦 Kirim Semua Brosur`,
        `*0.* ↩️ Kembali ke Menu Utama`,
      ].join('\n');
    }

    // MAIN_MENU
    if (input === '1') {
      await prisma.expoGuest.update({
        where: { id: guest.id },
        data: { chatbot_state: 'AWAIT_RATING', last_interaction_at: new Date() },
      });
      return `Seberapa menarik *Stand ${guest.stand_name}* menurut Kakak?\nBalas dengan angka *1* (Kurang) sampai *5* (Sangat Keren! ⭐)`;
    }

    if (input === '2') {
      await prisma.expoGuest.update({
        where: { id: guest.id },
        data: { chatbot_state: 'AWAIT_FEEDBACK', last_interaction_at: new Date() },
      });
      return `Silakan ketik *kritik, saran, atau kesan* Kakak selama mengunjungi *Stand ${guest.stand_name}* 👇`;
    }

    if (input === '3') {
      await prisma.expoGuest.update({
        where: { id: guest.id },
        data: { is_interested_ppdb: true, last_interaction_at: new Date() },
      });
      return [
        `Wah senang sekali Kak *${guest.nama_pengunjung}* tertarik dengan *${guest.stand_name}*! 🎓`,
        `Data minat Kakak sudah kami catat untuk tim PPDB/SPMB *${schoolName}*.`,
        ...(sekolah?.website ? [`Info lengkap juga dapat dilihat di: ${sekolah.website}`] : []),
        ``,
        `Silakan pilih menu lain atau balas *0* untuk selesai:`,
        `*1.* ⭐ Rating Stand  |  *2.* ✍️ Saran  |  *4.* 📄 Brosur  |  *0.* ✅ Selesai`,
      ].join('\n');
    }

    if (input === '4') {
      await prisma.expoGuest.update({
        where: { id: guest.id },
        data: { requested_brochure: true, last_interaction_at: new Date() },
      });

      const brochures = await this.getStandBrochuresForGuest(guest.tenant_id, guest.jurusan_id, guest.Jurusan);
      if (brochures.length === 1) {
        const chosen = brochures[0];
        const ok = await this.sendSingleBrochureWa(guest.tenant_id, guest.no_hp, chosen, schoolName, guest.stand_name);
        if (ok) {
          return [
            `✅ Brosur *${chosen.title}* (*${guest.stand_name}*) baru saja kami kirimkan ke chat ini ya Kak *${guest.nama_pengunjung}*!`,
            ``,
            `Pilih menu lain atau balas *0* untuk selesai:`,
            `*1.* ⭐ Rating Stand  |  *2.* ✍️ Saran  |  *3.* 🎓 Info PPDB  |  *0.* ✅ Selesai`,
          ].join('\n');
        }
      } else if (brochures.length > 1) {
        await prisma.expoGuest.update({
          where: { id: guest.id },
          data: { chatbot_state: 'AWAIT_BROCHURE', last_interaction_at: new Date() },
        });
        const listLines = brochures.map((b, i) => `*${i + 1}.* ${b.title}`);
        return [
          `📄 *Pilih Brosur Stand ${guest.stand_name}:*`,
          `Silakan balas dengan *angka* brosur yang ingin Kakak dapatkan:`,
          ``,
          ...listLines,
          `*9.* 📦 Kirim Semua Brosur`,
          `*0.* ↩️ Kembali ke Menu Utama`,
        ].join('\n');
      }

      const portalHint = guest.Tenant.subdomain ? `https://${guest.Tenant.subdomain}.absenta.id` : sekolah?.website || '';
      return [
        `📄 *Profil & Informasi ${guest.stand_name}*`,
        `Jurusan *${guest.stand_name}* di *${schoolName}* membekali peserta didik dengan praktik industri nyata, sertifikasi kompetensi, dan peluang kerja/wirausaha luas.`,
        ...(portalHint ? [`Kunjungi portal resmi kami di: ${portalHint}`] : []),
        `Kakak juga bisa bertanya langsung ke petugas stand kami di lokasi ya! 😊`,
        ``,
        `Pilih menu lain atau balas *0* untuk selesai:`,
        `*1.* ⭐ Rating Stand  |  *2.* ✍️ Saran  |  *3.* 🎓 Info PPDB  |  *0.* ✅ Selesai`,
      ].join('\n');
    }

    if (input === '5') {
      await prisma.expoGuest.update({
        where: { id: guest.id },
        data: { last_interaction_at: new Date() },
      });
      if (!guest.photo_url) {
        return [
          `📸 Kak *${guest.nama_pengunjung}* belum melampirkan foto selfie saat mengisi buku tamu di *Stand ${guest.stand_name}*.`,
          ``,
          `Silakan pilih menu lain atau balas *0* untuk selesai:`,
          `*1.* ⭐ Rating Stand  |  *2.* ✍️ Saran  |  *4.* 📄 Brosur  |  *0.* ✅ Selesai`,
        ].join('\n');
      }
      try {
        const photoBuffer = await this.readBrochureBuffer(guest.photo_url);
        const lower = guest.photo_url.toLowerCase();
        const mime = lower.endsWith('.png')
          ? 'image/png'
          : lower.endsWith('.webp')
          ? 'image/webp'
          : 'image/jpeg';
        const caption = `📸 Foto kenang-kenangan Kak *${guest.nama_pengunjung}* di *Stand ${guest.stand_name}* (${schoolName})! ✨`;
        const ok = await waGatewayService.sendImage(
          guest.tenant_id,
          guest.no_hp,
          photoBuffer.toString('base64'),
          caption,
          mime
        );
        if (ok) {
          return [
            `✅ Foto selfie Kak *${guest.nama_pengunjung}* baru saja kami kirimkan ke chat ini!`,
            ``,
            `Pilih menu lain atau balas *0* untuk selesai:`,
            `*1.* ⭐ Rating Stand  |  *2.* ✍️ Saran  |  *4.* 📄 Brosur  |  *0.* ✅ Selesai`,
          ].join('\n');
        }
      } catch (err) {
        appLogger.warn({ err, guestId: guest.id }, '[ExpoGuest] Gagal kirim ulang foto selfie WA');
      }
      return `⚠️ Maaf Kak *${guest.nama_pengunjung}*, terjadi kendala saat mengambil foto selfie. Silakan coba lagi sebentar ya.`;
    }

    if (upper === 'MENU') {
      await prisma.expoGuest.update({
        where: { id: guest.id },
        data: { last_interaction_at: new Date() },
      });
      return buildExpoMainMenuMessage(guest.nama_pengunjung, guest.stand_name, schoolName);
    }

    // Jika mengetik teks lain di MAIN_MENU, anggap tidak valid & tampilkan panduan ringkas
    return [
      `Halo Kak *${guest.nama_pengunjung}*, silakan balas dengan angka *1*–*5* untuk memilih menu *Stand ${guest.stand_name}* ya:`,
      `*1.* ⭐ Rating Stand (1–5)`,
      `*2.* ✍️ Kritik & Saran`,
      `*3.* 🎓 Info Pendaftaran / Jurusan`,
      `*4.* 📄 Minta Brosur Jurusan`,
      `*5.* 📸 Ambil Foto Selfie Saya`,
      `*0.* ✅ Selesai`,
    ].join('\n');
  }

  private static async getStandBrochuresForGuest(
    tenantId: string,
    jurusanId: string | null,
    legacyJurusan?: {
      brochure_url?: string | null;
      brochure_filename?: string | null;
      brochure_mime?: string | null;
      nama?: string | null;
    } | null
  ) {
    const rows = await prisma.expoStandBrochure.findMany({
      where: {
        tenant_id: tenantId,
        jurusan_id: jurusanId,
      },
      orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
    });
    if (rows.length > 0) {
      return rows.map((r) => ({
        id: r.id,
        title: r.title,
        file_url: r.file_url,
        filename: r.filename,
        mime_type: r.mime_type,
      }));
    }
    if (legacyJurusan?.brochure_url) {
      return [
        {
          id: 'legacy',
          title: legacyJurusan.brochure_filename || `Brosur ${legacyJurusan.nama || 'Jurusan'}`,
          file_url: legacyJurusan.brochure_url,
          filename: legacyJurusan.brochure_filename || 'brosur.pdf',
          mime_type: legacyJurusan.brochure_mime || 'application/pdf',
        },
      ];
    }
    return [];
  }

  private static async readBrochureBuffer(fileUrl: string): Promise<Buffer> {
    try {
      return await storageService.readFileBuffer(fileUrl);
    } catch (storageErr) {
      const absPath = path.resolve(process.cwd(), fileUrl);
      if (fs.existsSync(absPath)) {
        return fs.promises.readFile(absPath);
      }
      throw storageErr;
    }
  }

  private static async sendSingleBrochureWa(
    tenantId: string,
    phone: string,
    brochure: { title: string; file_url: string; filename: string; mime_type: string },
    schoolName: string,
    standName: string
  ): Promise<boolean> {
    try {
      const fileBuffer = await this.readBrochureBuffer(brochure.file_url);
      const fileBase64 = fileBuffer.toString('base64');
      const caption = `📄 *${brochure.title}* (${standName} — ${schoolName})`;
      if (brochure.mime_type.startsWith('image/')) {
        await waGatewayService.sendImage(tenantId, phone, fileBase64, caption, brochure.mime_type);
      } else {
        await waGatewayService.sendDocument(
          tenantId,
          phone,
          fileBase64,
          brochure.filename,
          brochure.mime_type,
          caption
        );
      }
      return true;
    } catch (err) {
      appLogger.warn({ err, brochureTitle: brochure.title }, '[ExpoGuest] Gagal kirim brosur WA');
      return false;
    }
  }

  /**
   * Dashboard Admin / Panitia Expo: statistik, daftar jurusan untuk cetak QR, dan tabel tamu/feedback.
   */
  static async getAdminDashboard(
    tenantId: string,
    filter: { jurusan_id?: string; search?: string }
  ) {
    const cleanSearch = filter.search ? String(filter.search).trim().slice(0, 80) : '';
    const [tenant, jurusanList, brochures, guests] = await Promise.all([
      prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { id: true, subdomain: true, name: true },
      }),
      prisma.jurusan.findMany({
        where: { tenant_id: tenantId },
        select: {
          id: true,
          nama: true,
          kode: true,
          singkatan: true,
          warna: true,
          logo_url: true,
          brochure_url: true,
          brochure_filename: true,
          brochure_mime: true,
        },
        orderBy: { nama: 'asc' },
      }),
      prisma.expoStandBrochure.findMany({
        where: { tenant_id: tenantId },
        orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
      }),
      prisma.expoGuest.findMany({
        where: {
          tenant_id: tenantId,
          ...(filter.jurusan_id ? { jurusan_id: filter.jurusan_id } : {}),
          ...(cleanSearch
            ? {
                OR: [
                  { nama_pengunjung: { contains: cleanSearch, mode: 'insensitive' } },
                  { no_hp: { contains: cleanSearch } },
                  { asal_instansi: { contains: cleanSearch, mode: 'insensitive' } },
                  { feedback_text: { contains: cleanSearch, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        include: {
          Jurusan: { select: { id: true, nama: true, kode: true, singkatan: true } },
        },
        orderBy: { created_at: 'desc' },
        take: 500,
      }),
    ]);

    const ratedGuests = guests.filter((g) => typeof g.rating === 'number' && g.rating > 0);
    const avgRating =
      ratedGuests.length > 0
        ? Number((ratedGuests.reduce((acc, g) => acc + (g.rating || 0), 0) / ratedGuests.length).toFixed(2))
        : 0;

    return {
      tenant_slug: tenant?.subdomain || '',
      school_name: tenant?.name || '',
      stats: {
        total_guests: guests.length,
        avg_rating: avgRating,
        total_rated: ratedGuests.length,
        total_feedback: guests.filter((g) => Boolean(g.feedback_text)).length,
        total_ppdb_interest: guests.filter((g) => g.is_interested_ppdb).length,
      },
      jurusan_list: jurusanList,
      brochures,
      guests,
    };
  }

  static async deleteGuest(tenantId: string, id: string) {
    const guest = await prisma.expoGuest.findFirst({
      where: { id, tenant_id: tenantId },
      select: { id: true, photo_url: true },
    });
    if (guest?.photo_url) {
      await storageService.delete(guest.photo_url).catch(() => {});
    }
    return prisma.expoGuest.deleteMany({
      where: { id, tenant_id: tenantId },
    });
  }

  static async uploadStandBrochure(
    tenantId: string,
    jurusanId: string,
    buffer: Buffer,
    originalFilename: string,
    mimetype: string,
    customTitle?: string
  ) {
    const cleanMime = String(mimetype || '').toLowerCase().trim();
    if (!ALLOWED_BROCHURE_MIMES.has(cleanMime)) {
      throw new Error('Format brosur harus berupa PDF atau Gambar (PNG, JPG, WEBP).');
    }
    if (buffer.length > 10 * 1024 * 1024) {
      throw new Error('Ukuran file brosur maksimal 10 MB.');
    }

    const isUmum = jurusanId === 'umum';
    if (!isUmum) {
      const jurusan = await prisma.jurusan.findFirst({
        where: { id: jurusanId, tenant_id: tenantId },
        select: { id: true },
      });
      if (!jurusan) {
        throw new Error('Jurusan tidak ditemukan.');
      }
    }

    const ext =
      path.extname(originalFilename || '') ||
      (cleanMime === 'application/pdf' ? '.pdf' : cleanMime === 'image/png' ? '.png' : '.jpg');
    const safeName = `${tenantId}_${jurusanId}_${Date.now()}${ext.replace(/[^a-zA-Z0-9.]/g, '')}`;
    const relPath = path.join('uploads', 'expo-brochures', safeName).replace(/\\/g, '/');

    await storageService.uploadBuffer(relPath, buffer, { contentType: cleanMime });

    const existingCount = await prisma.expoStandBrochure.count({
      where: { tenant_id: tenantId, jurusan_id: isUmum ? null : jurusanId },
    });

    const fallbackTitle = (originalFilename || 'Brosur').replace(/\.[^/.]+$/, '');
    const title = String(customTitle || '').trim() || fallbackTitle;

    return prisma.expoStandBrochure.create({
      data: {
        tenant_id: tenantId,
        jurusan_id: isUmum ? null : jurusanId,
        title,
        file_url: relPath,
        filename: originalFilename || safeName,
        mime_type: cleanMime,
        sort_order: existingCount + 1,
      },
    });
  }

  static async deleteStandBrochure(tenantId: string, brochureId: string) {
    const row = await prisma.expoStandBrochure.findFirst({
      where: { id: brochureId, tenant_id: tenantId },
    });
    if (row) {
      await storageService.delete(row.file_url).catch(() => {});
      const absPath = path.resolve(process.cwd(), row.file_url);
      if (fs.existsSync(absPath)) {
        await fs.promises.unlink(absPath).catch(() => {});
      }
      await prisma.expoStandBrochure.delete({ where: { id: row.id } });
      return;
    }

    // Legacy fallback: bila ID yang dikirim adalah jurusanId lama
    const jurusan = await prisma.jurusan.findFirst({
      where: { id: brochureId, tenant_id: tenantId },
      select: { id: true, brochure_url: true },
    });
    if (!jurusan) {
      throw new Error('Brosur tidak ditemukan.');
    }
    if (jurusan.brochure_url) {
      await storageService.delete(jurusan.brochure_url).catch(() => {});
      const oldAbs = path.resolve(process.cwd(), jurusan.brochure_url);
      if (fs.existsSync(oldAbs)) {
        await fs.promises.unlink(oldAbs).catch(() => {});
      }
    }
    await prisma.jurusan.update({
      where: { id: jurusan.id },
      data: { brochure_url: null, brochure_filename: null, brochure_mime: null },
    });
  }

  static async getPublicBrochureById(brochureId: string) {
    const row = await prisma.expoStandBrochure.findUnique({ where: { id: brochureId } });
    if (!row) throw new Error('Brosur tidak ditemukan.');
    const buffer = await this.readBrochureBuffer(row.file_url);
    return {
      buffer,
      filename: row.filename || 'brosur.pdf',
      mimetype: row.mime_type || 'application/pdf',
    };
  }

  static async getPublicStandBrochureFile(tenantIdentifier: string, jurusanKey: string) {
    const tenant = await publicPortalService.resolveTenant(tenantIdentifier);
    if (!tenant) throw new Error('Sekolah tidak ditemukan.');
    const jurusan = await prisma.jurusan.findFirst({
      where: {
        tenant_id: tenant.id,
        OR: [
          { id: jurusanKey },
          { kode: { equals: jurusanKey, mode: 'insensitive' } },
          { singkatan: { equals: jurusanKey, mode: 'insensitive' } },
        ],
      },
      select: { brochure_url: true, brochure_filename: true, brochure_mime: true },
    });
    if (!jurusan?.brochure_url) throw new Error('Brosur jurusan belum tersedia.');
    const buffer = await this.readBrochureBuffer(jurusan.brochure_url);
    return {
      buffer,
      filename: jurusan.brochure_filename || 'brosur.pdf',
      mimetype: jurusan.brochure_mime || 'application/pdf',
    };
  }

  static async getPublicGuestPhoto(guestId: string) {
    const guest = await prisma.expoGuest.findUnique({
      where: { id: guestId },
      select: { photo_url: true, nama_pengunjung: true },
    });
    if (!guest?.photo_url) throw new Error('Foto pengunjung tidak ditemukan.');
    const buffer = await this.readBrochureBuffer(guest.photo_url);
    const lower = guest.photo_url.toLowerCase();
    const ext = lower.endsWith('.png') ? 'png' : lower.endsWith('.webp') ? 'webp' : 'jpg';
    const mimetype =
      ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    const safeNama = String(guest.nama_pengunjung || 'pengunjung').replace(/[^a-zA-Z0-9_-]/g, '_');
    return { buffer, mimetype, filename: `Selfie-${safeNama}.${ext}` };
  }
}
