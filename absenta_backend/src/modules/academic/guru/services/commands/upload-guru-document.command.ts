import { prisma } from '@/utils/prisma';
import { DocumentStorageService } from '../../../../document-center/services/document-storage.service';
import { storageService } from '@/infra/storage/storage.service';
import { MultipartFile } from '@fastify/multipart';

const storage = new DocumentStorageService();

export async function uploadGuruDocumentCommand(params: {
  tenantId: string;
  guruId: string;
  judul: string;
  kategori: string;
  actorUserId?: string;
  file: MultipartFile;
}) {
  const { tenantId, guruId, judul, kategori, actorUserId, file } = params;

  // 1. Validasi Guru
  const teacher = await prisma.guru.findFirst({
    where: {
      id: guruId,
      ...(tenantId && tenantId !== 'system' ? { tenant_id: tenantId } : {})
    }
  });
  if (!teacher) {
    const notFoundError: any = new Error('Guru tidak ditemukan');
    notFoundError.statusCode = 404;
    throw notFoundError;
  }

  const effectiveTenantId = teacher.tenant_id;

  // 2. Simpan file fisik
  const safeName = teacher.nama_guru || 'guru';
  const cleanName = safeName.replace(/[^\w\- ]+/g, '_').replace(/\s+/g, '_').trim();
  const nipSegment = teacher.nip || 'no-nip';
  const subFolder = `guru/${nipSegment}_${cleanName}`;

  const stored = await storage.saveFile({
    tenantId: effectiveTenantId,
    category: kategori,
    file,
    subFolder
  });

  // 3. Simpan record di database
  const doc = await prisma.guruDocument.create({
    data: {
      tenant_id: effectiveTenantId,
      guru_id: guruId,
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
    const previousFotoUrl = teacher.foto;
    const downloadUrl = `/academic/guru/${guruId}/documents/${doc.id}/download`;
    await prisma.guru.update({
      where: { id: guruId },
      data: { foto: downloadUrl }
    });

    // Hapus foto profil lama (fisik + record DB) agar idempoten / 1 foto aktif
    const oldPhotos = await prisma.guruDocument.findMany({
      where: {
        tenant_id: effectiveTenantId,
        guru_id: guruId,
        kategori: 'FOTO',
        id: { not: doc.id }
      },
      select: { id: true, file_storage_path: true }
    });
    if (oldPhotos.length > 0) {
      await Promise.all(oldPhotos.map((old) => storage.deleteFile(old.file_storage_path)));
      await prisma.guruDocument.deleteMany({
        where: { id: { in: oldPhotos.map((old) => old.id) } }
      });
    }

    // Bersihkan foto legacy dari endpoint /api/uploads/... jika tidak lagi dipakai record lain
    if (previousFotoUrl && previousFotoUrl.startsWith('/api/uploads/')) {
      const stillReferenced = await prisma.guru.count({
        where: { tenant_id: effectiveTenantId, foto: previousFotoUrl }
      });
      if (stillReferenced === 0) {
        const legacyKey = previousFotoUrl.replace(/^\/api\//, '');
        await storageService.delete(legacyKey).catch(() => null);
      }
    }
  }

  const { cacheInvalidationService } = await import('@/utils/cache-invalidation.service');
  await cacheInvalidationService.invalidateAcademicCache(tenantId);

  return doc;
}
