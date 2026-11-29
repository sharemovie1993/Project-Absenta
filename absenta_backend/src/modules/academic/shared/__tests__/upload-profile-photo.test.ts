const mockSaveFile = jest.fn();
const mockDeleteFile = jest.fn();
const mockStorageDelete = jest.fn();
const mockInvalidateAcademicCache = jest.fn();

jest.mock('@/utils/prisma', () => ({
  prisma: {
    siswa: {
      findFirst: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    siswaDocument: {
      create: jest.fn(),
      findMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    guru: {
      findFirst: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    guruDocument: {
      create: jest.fn(),
      findMany: jest.fn(),
      deleteMany: jest.fn(),
    },
  },
}));

jest.mock('@/modules/document-center/services/document-storage.service', () => ({
  DocumentStorageService: jest.fn().mockImplementation(() => ({
    saveFile: mockSaveFile,
    deleteFile: mockDeleteFile,
  })),
}));

jest.mock('@/infra/storage/storage.service', () => ({
  storageService: {
    delete: mockStorageDelete,
  },
}));

jest.mock('@/utils/cache-invalidation.service', () => ({
  cacheInvalidationService: {
    invalidateAcademicCache: mockInvalidateAcademicCache,
  },
}));

import { prisma } from '@/utils/prisma';
import { uploadSiswaDocumentCommand } from '../../siswa/services/commands/upload-siswa-document.command';
import { uploadGuruDocumentCommand } from '../../guru/services/commands/upload-guru-document.command';

const mockPrisma = prisma as any;

const dummyFile = {
  filename: 'pas-foto.jpg',
  mimetype: 'image/jpeg',
  file: {} as any,
} as any;

describe('Zero-Orphan Profile Photo Replace (Siswa & Guru)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSaveFile.mockResolvedValue({
      originalName: 'pas-foto.jpg',
      relativePath: 'storage/documents/t-1/new-photo.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 12345,
    });
    mockDeleteFile.mockResolvedValue(undefined);
    mockStorageDelete.mockResolvedValue(undefined);
    mockInvalidateAcademicCache.mockResolvedValue(undefined);
  });

  describe('uploadSiswaDocumentCommand', () => {
    it('mengganti foto profil siswa, menghapus dokumen FOTO lama (fisik + DB), dan membersihkan file legacy /api/uploads/', async () => {
      mockPrisma.siswa.findFirst.mockResolvedValue({
        id: 'siswa-1',
        tenant_id: 't-1',
        nama_siswa: 'Budi Santoso',
        nis: '2026001',
        foto: '/api/uploads/t-1/legacy-hash.jpg',
      });
      mockPrisma.siswaDocument.create.mockResolvedValue({ id: 'doc-new' });
      mockPrisma.siswa.update.mockResolvedValue({});
      mockPrisma.siswaDocument.findMany.mockResolvedValue([
        { id: 'doc-old', file_storage_path: 'storage/documents/t-1/old-photo.jpg' },
      ]);
      mockPrisma.siswaDocument.deleteMany.mockResolvedValue({ count: 1 });
      mockPrisma.siswa.count.mockResolvedValue(0);

      await uploadSiswaDocumentCommand({
        tenantId: 't-1',
        siswaId: 'siswa-1',
        judul: 'Foto Profil',
        kategori: 'FOTO',
        file: dummyFile,
      });

      expect(mockPrisma.siswa.update).toHaveBeenCalledWith({
        where: { id: 'siswa-1' },
        data: { foto: '/academic/siswa/siswa-1/documents/doc-new/download' },
      });
      expect(mockDeleteFile).toHaveBeenCalledWith('storage/documents/t-1/old-photo.jpg');
      expect(mockPrisma.siswaDocument.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['doc-old'] } },
      });
      expect(mockStorageDelete).toHaveBeenCalledWith('uploads/t-1/legacy-hash.jpg');
    });

    it('TIDAK menghapus file legacy /api/uploads/ jika masih dipakai oleh siswa lain', async () => {
      mockPrisma.siswa.findFirst.mockResolvedValue({
        id: 'siswa-1',
        tenant_id: 't-1',
        nama_siswa: 'Budi Santoso',
        nis: '2026001',
        foto: '/api/uploads/t-1/shared-avatar.jpg',
      });
      mockPrisma.siswaDocument.create.mockResolvedValue({ id: 'doc-new' });
      mockPrisma.siswa.update.mockResolvedValue({});
      mockPrisma.siswaDocument.findMany.mockResolvedValue([]);
      mockPrisma.siswa.count.mockResolvedValue(2);

      await uploadSiswaDocumentCommand({
        tenantId: 't-1',
        siswaId: 'siswa-1',
        judul: 'Foto Profil',
        kategori: 'FOTO',
        file: dummyFile,
      });

      expect(mockStorageDelete).not.toHaveBeenCalled();
    });

    it('dokumen non-FOTO (misal KK) tidak mengubah pointer foto profil dan tidak menghapus dokumen lama', async () => {
      mockPrisma.siswa.findFirst.mockResolvedValue({
        id: 'siswa-1',
        tenant_id: 't-1',
        nama_siswa: 'Budi Santoso',
        nis: '2026001',
        foto: '/academic/siswa/siswa-1/documents/doc-foto/download',
      });
      mockPrisma.siswaDocument.create.mockResolvedValue({ id: 'doc-kk' });

      await uploadSiswaDocumentCommand({
        tenantId: 't-1',
        siswaId: 'siswa-1',
        judul: 'Kartu Keluarga',
        kategori: 'KK',
        file: dummyFile,
      });

      expect(mockPrisma.siswa.update).not.toHaveBeenCalled();
      expect(mockDeleteFile).not.toHaveBeenCalled();
      expect(mockStorageDelete).not.toHaveBeenCalled();
    });
  });

  describe('uploadGuruDocumentCommand', () => {
    it('mengganti foto profil guru, menghapus foto lama, membersihkan file legacy, dan menginvalidasi cache akademik', async () => {
      mockPrisma.guru.findFirst.mockResolvedValue({
        id: 'guru-1',
        tenant_id: 't-1',
        nama_guru: 'Siti Aminah',
        nip: '19850101',
        foto: '/api/uploads/t-1/old-guru.jpg',
      });
      mockPrisma.guruDocument.create.mockResolvedValue({ id: 'gdoc-new' });
      mockPrisma.guru.update.mockResolvedValue({});
      mockPrisma.guruDocument.findMany.mockResolvedValue([
        { id: 'gdoc-old', file_storage_path: 'storage/documents/t-1/old-guru-doc.jpg' },
      ]);
      mockPrisma.guruDocument.deleteMany.mockResolvedValue({ count: 1 });
      mockPrisma.guru.count.mockResolvedValue(0);

      await uploadGuruDocumentCommand({
        tenantId: 't-1',
        guruId: 'guru-1',
        judul: 'Foto Formal Guru',
        kategori: 'FOTO',
        file: dummyFile,
      });

      expect(mockPrisma.guru.update).toHaveBeenCalledWith({
        where: { id: 'guru-1' },
        data: { foto: '/academic/guru/guru-1/documents/gdoc-new/download' },
      });
      expect(mockDeleteFile).toHaveBeenCalledWith('storage/documents/t-1/old-guru-doc.jpg');
      expect(mockPrisma.guruDocument.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['gdoc-old'] } },
      });
      expect(mockStorageDelete).toHaveBeenCalledWith('uploads/t-1/old-guru.jpg');
      expect(mockInvalidateAcademicCache).toHaveBeenCalledWith('t-1');
    });
  });
});
