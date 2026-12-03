// @ts-nocheck
import { appLogger } from '@/utils/app-logger';
import { getTenantTimezone } from '@/utils/timezone.utils';
import { prisma } from '@/utils/prisma';

export interface CreateCategoryDto {
    code: string;
    name: string;
    description?: string;
    color?: string;
    order?: number;
    isMandatory?: boolean;
    isWithdrawable?: boolean;
    withdrawRule?: string;
    defaultAmount?: number | null;
    isIncludedInShu?: boolean;
    accountCode?: string;
}

export class SavingCategoryService {
    /** Memastikan kategori simpanan default (POKOK, WAJIB, SUKARELA) terpopulasi untuk tenant.
     *  Menggunakan createMany + skipDuplicates agar atomic dan aman dari race condition.
     */
    static async ensureDefaultCategories(tenantId: string, tx?: any) {
        const client = tx || prisma;
        // Cek cepat
        const count = await client.savingCategory.count({ where: { tenantId } });
        if (count >= 4) return; // Sudah ada semua default

        const defaults = [
            {
                code: 'POKOK',
                name: 'Simpanan Pokok',
                description: 'Setoran awal saat pertama kali mendaftar sebagai anggota.',
                color: '#4F46E5', // Indigo
                order: 1,
                isMandatory: false, // Simpanan Pokok BUKAN iuran bulanan (hanya 1x saat daftar)
                isWithdrawable: false,
                withdrawRule: 'MEMBERSHIP_TERMINATION',
                defaultAmount: 100000,
                isIncludedInShu: true,
                accountCode: '2011', // Simpanan Pokok
            },
            {
                code: 'WAJIB',
                name: 'Simpanan Wajib',
                description: 'Iuran wajib yang disetor setiap bulan secara berkala.',
                color: '#0EA5E9', // Sky
                order: 2,
                isMandatory: true,
                isWithdrawable: false,
                withdrawRule: 'MEMBERSHIP_TERMINATION',
                defaultAmount: 20000,
                isIncludedInShu: true,
                accountCode: '2012', // Simpanan Wajib
            },
            {
                code: 'SUKARELA',
                name: 'Simpanan Sukarela',
                description: 'Tabungan bebas/sukarela yang dapat disetor & diambil kapan saja.',
                color: '#10B981', // Emerald
                order: 3,
                isMandatory: false,
                isWithdrawable: true,
                withdrawRule: 'ANYTIME',
                defaultAmount: null,
                isIncludedInShu: false,
                accountCode: '2013', // Simpanan Sukarela
            },
            {
                code: 'SHR',
                name: 'Simpanan Hari Raya',
                description: 'Tabungan khusus anggota yang dipersiapkan untuk kebutuhan hari raya.',
                color: '#F59E0B', // Amber
                order: 4,
                isMandatory: false,
                isWithdrawable: true,
                withdrawRule: 'RESTRICTED',
                defaultAmount: null,
                isIncludedInShu: false,
                accountCode: '2014', // Simpanan Hari Raya
            }
        ];

        // createMany dengan skipDuplicates — atomic, aman dari race condition concurrent
        await client.savingCategory.createMany({
            data: defaults.map((d: any) => ({ tenantId, ...d, isActive: true })),
            skipDuplicates: true,
        });
    }

    /** Ambil semua kategori simpanan aktif milik tenant */
    static async getCategories(tenantId: string) {
        await this.ensureDefaultCategories(tenantId);
        return prisma.savingCategory.findMany({
            where: { tenantId, isActive: true },
            orderBy: { order: 'asc' },
        });
    }

    /** Ambil semua kategori termasuk non-aktif (untuk admin) */
    static async getAllCategories(tenantId: string) {
        await this.ensureDefaultCategories(tenantId);
        return prisma.savingCategory.findMany({
            where: { tenantId },
            orderBy: { order: 'asc' },
            include: {
                _count: { select: { Savings: true } },
            },
        });
    }

    /** Ambil satu kategori by id */
    static async getCategoryById(id: string, tenantId: string) {
        return prisma.savingCategory.findFirst({
            where: { id, tenantId },
        });
    }

    /** Buat kategori simpanan baru (custom per tenant) */
    static async createCategory(tenantId: string, data: CreateCategoryDto) {
        // Validasi kode unik per tenant
        const existing = await prisma.savingCategory.findFirst({
            where: { tenantId, code: data.code.toUpperCase() },
        });
        if (existing) throw new Error(`Kode simpanan '${data.code}' sudah ada di koperasi ini.`);

        const isPokok = data.code.toUpperCase() === 'POKOK';

        return prisma.savingCategory.create({
            data: {
                tenantId,
                code: data.code.toUpperCase(),
                name: data.name,
                description: data.description,
                color: data.color ?? '#6B7280',
                order: data.order ?? 99,
                isMandatory: isPokok ? false : (data.isMandatory ?? false),
                isWithdrawable: isPokok ? false : (data.isWithdrawable ?? true),
                isVisibleToMember: (data as any).isVisibleToMember ?? true,
                withdrawRule: isPokok ? 'MEMBERSHIP_TERMINATION' : (data.withdrawRule ?? 'ANYTIME'),
                defaultAmount: data.defaultAmount ?? null,
                isIncludedInShu: isPokok ? true : (data.isIncludedInShu ?? false),
                accountCode: data.accountCode ?? '2010',
                isActive: true,
            },
        });
    }

    /** Update kategori simpanan */
    static async updateCategory(id: string, tenantId: string, data: Partial<CreateCategoryDto>) {
        const category = await prisma.savingCategory.findFirst({ where: { id, tenantId } });
        if (!category) throw new Error('Kategori tidak ditemukan.');

        // Jika kode diubah, pastikan tidak bentrok
        if (data.code && data.code.toUpperCase() !== category.code) {
            const conflict = await prisma.savingCategory.findFirst({
                where: { tenantId, code: data.code.toUpperCase(), NOT: { id } },
            });
            if (conflict) throw new Error(`Kode simpanan '${data.code}' sudah digunakan.`);
        }

        const isPokok = (data.code?.toUpperCase() || category.code) === 'POKOK';
        const effectiveIsMandatory = isPokok ? false : data.isMandatory;

        return prisma.savingCategory.update({
            where: { id },
            data: {
                ...(data.name && { name: data.name }),
                ...(data.description !== undefined && { description: data.description }),
                ...(data.color && { color: data.color }),
                ...(data.order !== undefined && { order: data.order }),
                ...(effectiveIsMandatory !== undefined && { isMandatory: effectiveIsMandatory }),
                ...(data.isWithdrawable !== undefined && { isWithdrawable: isPokok ? false : data.isWithdrawable }),
                ...((data as any).isVisibleToMember !== undefined && { isVisibleToMember: Boolean((data as any).isVisibleToMember) }),
                ...(data.withdrawRule && { withdrawRule: isPokok ? 'MEMBERSHIP_TERMINATION' : data.withdrawRule }),
                ...(data.defaultAmount !== undefined && { defaultAmount: data.defaultAmount }),
                ...(data.isIncludedInShu !== undefined && { isIncludedInShu: isPokok ? true : data.isIncludedInShu }),
                ...(data.accountCode && { accountCode: data.accountCode }),
                ...(data.code && { code: data.code.toUpperCase() }),
                ...((data as any).isActive !== undefined && { isActive: Boolean((data as any).isActive) }),
            },
        });
    }

    /** Toggle aktif/nonaktif (soft-archive: tetap aman meski sudah ada data rekening historis) */
    static async toggleActive(id: string, tenantId: string) {
        const category = await prisma.savingCategory.findFirst({
            where: { id, tenantId },
        });
        if (!category) throw new Error('Kategori tidak ditemukan.');

        return prisma.savingCategory.update({
            where: { id },
            data: { isActive: !category.isActive },
        });
    }

    /** Hapus kategori simpanan jika belum digunakan */
    static async deleteCategory(id: string, tenantId: string) {
        const category = await prisma.savingCategory.findFirst({
            where: { id, tenantId },
            include: { _count: { select: { Savings: true } } },
        });
        if (!category) throw new Error('Kategori tidak ditemukan.');

        // Tidak boleh hapus jika masih ada data saving
        if (category._count.Savings > 0) {
            throw new Error(
                `Kategori '${category.name}' masih digunakan oleh ${category._count.Savings} rekening simpanan. Tidak dapat dihapus.`
            );
        }

        return prisma.savingCategory.delete({
            where: { id },
        });
    }

    /**
     * Ambil daftar peserta terdaftar (monthlyCommitment > 0) dan kandidat anggota belum terdaftar
     * untuk suatu kategori program simpanan (mis. SHR / Sukarela).
     */
    static async getProgramEnrollments(categoryId: string, tenantId: string) {
        const category = await prisma.savingCategory.findFirst({
            where: { id: categoryId, tenantId },
        });
        if (!category) throw new Error('Kategori simpanan tidak ditemukan.');

        const members = await prisma.member.findMany({
            where: { tenantId, status: 'ACTIVE' },
            include: {
                Guru: { select: { nama_guru: true } },
                Siswa: { select: { nama_siswa: true } },
                User: { select: { full_name: true } },
                savings: {
                    where: { categoryId },
                    select: {
                        id: true,
                        amount: true,
                        monthlyCommitment: true,
                        enrolledAt: true,
                    },
                },
            },
            orderBy: { memberNo: 'asc' },
        });

        const enrolled: Array<{
            memberId: string;
            memberNo: string;
            name: string;
            memberType: string;
            savingId: string;
            balance: number;
            monthlyCommitment: number;
            enrolledAt: string | null;
        }> = [];

        const availableMembers: Array<{
            memberId: string;
            memberNo: string;
            name: string;
            memberType: string;
            balance: number;
        }> = [];

        for (const m of members) {
            const resolvedName =
                m.Guru?.nama_guru || m.User?.full_name || m.Siswa?.nama_siswa || m.memberNo;
            const resolvedType =
                m.type || (m.guruId ? 'TEACHER' : m.siswaId ? 'STUDENT' : 'GENERAL');
            const saving = m.savings[0];
            const commitment = saving?.monthlyCommitment ? Number(saving.monthlyCommitment) : 0;

            if (saving && commitment > 0) {
                enrolled.push({
                    memberId: m.id,
                    memberNo: m.memberNo,
                    name: resolvedName,
                    memberType: resolvedType,
                    savingId: saving.id,
                    balance: Number(saving.amount || 0),
                    monthlyCommitment: commitment,
                    enrolledAt: saving.enrolledAt ? saving.enrolledAt.toISOString() : null,
                });
            } else {
                availableMembers.push({
                    memberId: m.id,
                    memberNo: m.memberNo,
                    name: resolvedName,
                    memberType: resolvedType,
                    balance: Number(saving?.amount || 0),
                });
            }
        }

        const totalMonthlyCommitment = enrolled.reduce((acc, item) => acc + item.monthlyCommitment, 0);

        return {
            category: {
                id: category.id,
                code: category.code,
                name: category.name,
                color: category.color,
                isMandatory: category.isMandatory,
                defaultAmount: category.defaultAmount ? Number(category.defaultAmount) : 0,
            },
            summary: {
                enrolledCount: enrolled.length,
                availableCount: availableMembers.length,
                totalMonthlyCommitment,
            },
            enrolled,
            availableMembers,
        };
    }

    /**
     * Daftarkan atau perbarui komitmen potongan gaji bulanan (1 atau banyak anggota sekaligus)
     * pada program simpanan tertentu (mis. SHR).
     */
    static async upsertProgramEnrollments(
        categoryId: string,
        tenantId: string,
        items: Array<{ memberId: string; monthlyCommitment: number }>
    ) {
        const category = await prisma.savingCategory.findFirst({
            where: { id: categoryId, tenantId },
        });
        if (!category) throw new Error('Kategori simpanan tidak ditemukan.');
        if (!items || items.length === 0) throw new Error('Minimal pilih 1 anggota untuk didaftarkan.');

        const memberIds = Array.from(new Set(items.map((i) => i.memberId)));
        const validMembers = await prisma.member.findMany({
            where: { id: { in: memberIds }, tenantId, status: 'ACTIVE' },
            select: { id: true },
        });
        const validSet = new Set(validMembers.map((m) => m.id));

        const now = new Date();
        let processedCount = 0;

        await prisma.$transaction(async (tx) => {
            for (const item of items) {
                if (!validSet.has(item.memberId)) continue;
                const amount = Math.max(0, Math.round(Number(item.monthlyCommitment) || 0));
                if (amount <= 0) continue;

                const existing = await tx.saving.findUnique({
                    where: {
                        memberId_categoryId: {
                            memberId: item.memberId,
                            categoryId,
                        },
                    },
                });

                if (existing) {
                    await tx.saving.update({
                        where: { id: existing.id },
                        data: {
                            monthlyCommitment: amount,
                            enrolledAt: existing.enrolledAt || now,
                        },
                    });
                } else {
                    await tx.saving.create({
                        data: {
                            memberId: item.memberId,
                            categoryId,
                            amount: 0,
                            monthlyCommitment: amount,
                            enrolledAt: now,
                        },
                    });
                }
                processedCount++;
            }
        });

        return {
            processedCount,
            categoryCode: category.code,
            categoryName: category.name,
        };
    }

    /**
     * Hentikan keikutsertaan potongan gaji rutin anggota dari program simpanan ini.
     * Saldo simpanan yang sudah terkumpul TIDAK dihapus (tetap aman di rekening anggota).
     */
    static async removeProgramEnrollment(categoryId: string, memberId: string, tenantId: string) {
        const category = await prisma.savingCategory.findFirst({
            where: { id: categoryId, tenantId },
        });
        if (!category) throw new Error('Kategori simpanan tidak ditemukan.');

        const member = await prisma.member.findFirst({
            where: { id: memberId, tenantId },
            select: { id: true },
        });
        if (!member) throw new Error('Anggota tidak ditemukan.');

        const existing = await prisma.saving.findUnique({
            where: {
                memberId_categoryId: { memberId, categoryId },
            },
        });
        if (!existing) {
            return { removed: false };
        }

        await prisma.saving.update({
            where: { id: existing.id },
            data: { monthlyCommitment: null },
        });

        return { removed: true };
    }
}
