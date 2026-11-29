import { prisma } from '@/utils/prisma';
import { DocumentStorageService } from '../../../../document-center/services/document-storage.service';
import { storageService } from '@/infra/storage/storage.service';
import { MultipartFile } from '@fastify/multipart';

const storage = new DocumentStorageService();

export async function uploadSiswaDocumentCommand(params: {
  tenantId: string;
  siswaId: string;
  judul: string;
  kategori: string;
  actorUserId?: string;
  file: MultipartFile;
}) {
  const { tenantId, siswaId, judul, kategori, actorUserId, file } = params;

  // 1. Validasi Siswa
  const student = await prisma.siswa.findFirst({
    where: {
      id: siswaId,
      ...(tenantId && tenantId !== 'system' ? { tenant_id: tenantId } : {})
    }
  });
  if (!student) {
    const notFoundError: any = new Error('Siswa tidak ditemukan');
    notFoundError.statusCode = 404;
    throw notFoundError;
  }

  const effectiveTenantId = student.tenant_id;

  // 2. Simpan file fisik
  const safeName = student.nama_siswa || 'siswa';
  const cleanName = safeName.replace(/[^\w\- ]+/g, '_').replace(/\s+/g, '_').trim();
  const nisSegment = student.nis || 'no-nis';
  const subFolder = `siswa/${nisSegment}_${cleanName}`;

  const stored = await storage.saveFile({
    tenantId: effectiveTenantId,
    category: kategori,
    file,
    subFolder
  });

  // 3. Simpan record di database
  const doc = await prisma.siswaDocument.create({
    data: {
      tenant_id: effectiveTenantId,
      siswa_id: siswaId,
      judul,
      kategori,
      file_original_name: stored.originalName,
      file_storage_path: stored.relativePath,
      mime_type: stored.mimeType,
      size_bytes: stored.sizeBytes,
      uploaded_by_user_id: actorUserId || null
    }
  });

  if (String(kategori).toUpperCase() === 'FOTO') {
    const previousFotoUrl = student.foto;
    const downloadUrl = `/academic/siswa/${siswaId}/documents/${doc.id}/download`;
    await prisma.siswa.update({
      where: { id: siswaId },
      data: { foto: downloadUrl }
    });

    // Hapus foto profil lama (fisik + record DB) agar idempoten / 1 foto aktif
    const oldPhotos = await prisma.siswaDocument.findMany({
      where: {
        tenant_id: effectiveTenantId,
        siswa_id: siswaId,
        kategori: 'FOTO',
        id: { not: doc.id }
      },
      select: { id: true, file_storage_path: true }
    });
    if (oldPhotos.length > 0) {
      await Promise.all(oldPhotos.map((old) => storage.deleteFile(old.file_storage_path)));
      await prisma.siswaDocument.deleteMany({
        where: { id: { in: oldPhotos.map((old) => old.id) } }
      });
    }

    // Bersihkan foto legacy dari endpoint /api/uploads/... jika tidak lagi dipakai record lain
    if (previousFotoUrl && previousFotoUrl.startsWith('/api/uploads/')) {
      const stillReferenced = await prisma.siswa.count({
        where: { tenant_id: effectiveTenantId, foto: previousFotoUrl }
      });
      if (stillReferenced === 0) {
        const legacyKey = previousFotoUrl.replace(/^\/api\//, '');
        await storageService.delete(legacyKey).catch(() => null);
      }
    }
  }

  return doc;
}
