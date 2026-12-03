// @ts-nocheck
import { appLogger } from '@/utils/app-logger';
import { getTenantTimezone } from '@/utils/timezone.utils';
import { prisma } from '../../../utils/prisma';
import { TransactionType } from '@prisma/client';
import { AccountingService } from '../laporan/accounting.service';

// Helper: resolve nama member dari relasi
const resolveMemberName = (member: {
    Siswa?: { nama_siswa: string } | null;
    Guru?: { nama_guru: string } | null;
    User?: { full_name: string } | null;
}): string =>
    member.Siswa?.nama_siswa ?? member.Guru?.nama_guru ?? member.User?.full_name ?? 'Unknown';

// Include member name resolvers yang dipakai di seluruh service
const MEMBER_NAME_INCLUDE = {
    Siswa: { select: { nama_siswa: true } },
    Guru:  { select: { nama_guru: true } },
    User:  { select: { full_name: true } },
};

// In-memory idempotency cache (TTL: 5 menit)
const idempotencyCache = new Map<string, { result: any; timestamp: number }>();
const IDEMPOTENCY_TTL_MS = 5 * 60 * 1000;

const cleanExpiredIdempotency = () => {
    const now = Date.now();
    for (const [key, val] of idempotencyCache.entries()) {
        if (now - val.timestamp > IDEMPOTENCY_TTL_MS) {
            idempotencyCache.delete(key);
        }
    }
};

export class SavingService {

    /** Ambil semua rekening simpanan dalam satu tenant */
    static async getSavings(tenantId: string, options?: { memberId?: string; userId?: string }) {
        const where: Record<string, unknown> = { member: { tenantId } };
        if (options?.memberId) where.memberId = options.memberId;
        if (options?.userId) {
            (where.member as Record<string, unknown>).OR = [
                { userId: options.userId },
                { Siswa: { user_id: options.userId } },
                { Guru: { user_id: options.userId } },
            ];
        }

        let savings = await prisma.saving.findMany({
            where,
            include: {
                category: true,
                member: { include: MEMBER_NAME_INCLUDE },
                transactions: { take: 10, orderBy: { date: 'desc' } },
            },
        });

        // Self-healing: jika query untuk memberId atau userId spesifik dan belum punya rekening simpanan, buatkan rekening default aktif
        if ((options?.memberId || options?.userId) && savings.length === 0) {
            const memberExists = await prisma.member.findFirst({
                where: options?.memberId
                    ? { id: options.memberId, tenantId }
                    : {
                          tenantId,
                          OR: [
                              { userId: options?.userId },
                              { Siswa: { user_id: options?.userId } },
                              { Guru: { user_id: options?.userId } },
                          ],
                      },
            });
            if (memberExists) {
                const { SavingCategoryService } = await import('./saving-category.service');
                await SavingCategoryService.ensureDefaultCategories(tenantId);
                const categories = await prisma.savingCategory.findMany({
                    where: { tenantId, isActive: true }
                });
                for (const cat of categories) {
                    await prisma.saving.create({
                        data: {
                            memberId: memberExists.id,
                            categoryId: cat.id,
                            amount: 0
                        }
                    });
                }
                savings = await prisma.saving.findMany({
                    where,
                    include: {
                        category: true,
                        member: { include: MEMBER_NAME_INCLUDE },
                        transactions: { take: 10, orderBy: { date: 'desc' } },
                    },
                });
            }
        }

        // Ambil rentang Tahun Buku aktif tenant
        const { FiscalYearGuard } = await import('../fiscal-year.guard');
        const activeFiscalYear = await FiscalYearGuard.getActiveFiscalYear(tenantId);
        const currentYear = new Date().getFullYear();
        const startDate = activeFiscalYear?.startDate ? new Date(activeFiscalYear.startDate) : new Date(currentYear, 0, 1);
        const endDate   = activeFiscalYear?.endDate   ? new Date(activeFiscalYear.endDate)   : new Date(currentYear, 11, 31, 23, 59, 59);
        const fiscalYearVal = activeFiscalYear?.year || currentYear;

        // Ambil akumulasi DEPOSIT tahun buku ini untuk setiap rekening
        const savingIds = savings.map(s => s.id);
        const fiscalDeposits = await prisma.savingTransaction.groupBy({
            by: ['savingId'],
            where: {
                savingId: { in: savingIds },
                type: 'DEPOSIT',
                date: { gte: startDate, lte: endDate },
            },
            _sum: { amount: true },
        });

        const depositMap = new Map<string, number>();
        fiscalDeposits.forEach(fd => {
            depositMap.set(fd.savingId, Number(fd._sum.amount || 0));
        });

        return savings.map(s => ({
            ...s,
            member: { ...s.member, name: resolveMemberName(s.member) },
            fiscalYearDepositAmount: depositMap.get(s.id) || 0,
            fiscalYearYear: fiscalYearVal,
        }));
    }

    /** Buat rekening simpanan baru untuk anggota */
    static async createSaving(memberId: string, categoryId: string, initialAmount = 0) {
        // Pastikan kategori ada dan aktif
        const category = await prisma.savingCategory.findFirst({
            where: { id: categoryId, isActive: true },
        });
        if (!category) throw new Error('Kategori simpanan tidak ditemukan atau sudah tidak aktif.');

        // Cek duplikasi — 1 anggota hanya boleh punya 1 rekening per kategori
        const existing = await prisma.saving.findFirst({ where: { memberId, categoryId } });
        if (existing) throw new Error(`Rekening simpanan '${category.name}' sudah ada untuk anggota ini.`);

        // Validasi initialAmount
        if (initialAmount < 0) throw new Error('Saldo awal tidak boleh negatif.');

        if (initialAmount === 0) {
            // Buat rekening tanpa setoran awal — tidak perlu jurnal
            return prisma.saving.create({
                data: { memberId, categoryId, amount: 0 },
                include: { category: true },
            });
        }

        // Jika ada initialAmount > 0, buat rekening + SavingTransaction + Journal dalam satu $transaction
        const member = await prisma.member.findUnique({ where: { id: memberId } });
        if (!member) throw new Error('Anggota tidak ditemukan.');

        // Pre-warm Chart of Accounts (di luar $transaction)
        await AccountingService.getOrCreateDefaultAccounts(member.tenantId);
        await AccountingService.resolveAccountId(member.tenantId, category.accountCode, category.name);

        return prisma.$transaction(async (tx) => {
            const saving = await tx.saving.create({
                data: { memberId, categoryId, amount: initialAmount },
                include: { category: true },
            });

            // Catat SavingTransaction untuk audit trail
            const txRecord = await tx.savingTransaction.create({
                data: {
                    savingId: saving.id,
                    amount: initialAmount,
                    type: 'DEPOSIT',
                    description: `Setoran Awal — ${category.name}`,
                }
            });

            // Double-entry journal: Kas Dr / Simpanan Cr
            await AccountingService.createJournalEntry(
                member.tenantId,
                `Setoran Awal ${category.name} (${member.memberNo})`,
                `SAV-INIT-${saving.id}`,
                [
                    { accountCode: '1010', type: 'DEBIT',  amount: initialAmount },
                    { accountCode: category.accountCode, type: 'CREDIT', amount: initialAmount },
                ],
                tx,
            );

            return saving;
        });
    }

    /** Proses transaksi: DEPOSIT / WITHDRAWAL / INTEREST / ADMIN_FEE */
    static async processTransaction(
        savingId: string,
        amount: number,
        type: TransactionType,
        description?: string,
        operatorUserId?: string,
        idempotencyKey?: string,
    ) {
        // [GUARD 0: Idempotency Guard (Anti-Double-Submit)]
        if (idempotencyKey) {
            cleanExpiredIdempotency();
            const cached = idempotencyCache.get(idempotencyKey);
            if (cached) {
                appLogger.info({ savingId, idempotencyKey }, 'coop.saving.idempotent_replay_cache');
                return cached.result;
            }

            // Database fallback check jika server pernah restart
            const existingTx = await prisma.savingTransaction.findFirst({
                where: {
                    savingId,
                    description: { contains: `[IDEM:${idempotencyKey}]` }
                }
            });
            if (existingTx) {
                appLogger.info({ savingId, idempotencyKey }, 'coop.saving.idempotent_replay_db');
                idempotencyCache.set(idempotencyKey, { result: existingTx, timestamp: Date.now() });
                return existingTx;
            }
        }

        // [GUARD 1: Validasi amount]
        if (!amount || isNaN(amount) || amount <= 0) {
            throw new Error('Nominal transaksi harus lebih dari 0.');
        }

        // [GUARD 2: Validasi type adalah enum yang valid]
        const validTypes: TransactionType[] = ['DEPOSIT', 'WITHDRAWAL', 'INTEREST', 'ADMIN_FEE'];
        if (!validTypes.includes(type)) {
            throw new Error(`Jenis transaksi tidak valid: ${type}.`);
        }

        const saving = await prisma.saving.findUnique({
            where: { id: savingId },
            include: { member: true, category: true },
        });
        if (!saving) throw new Error('Rekening simpanan tidak ditemukan.');

        // [GUARD 3: Anti-Self-Transaction]
        if (
            operatorUserId &&
            saving.member?.userId === operatorUserId &&
            (type === 'DEPOSIT' || type === 'WITHDRAWAL')
        ) {
            throw new Error('Operator tidak diperbolehkan melakukan transaksi tabungan pada akun milik sendiri.');
        }

        const tenantId = saving.member.tenantId;
        const savingsAccountCode = saving.category.accountCode;

        // [GUARD: Period Lock & Fiscal Year Validation]
        const { FiscalYearGuard } = await import('../fiscal-year.guard');
        await FiscalYearGuard.validateNotClosed(tenantId, new Date(), `Transaksi Tabungan (${type})`);

        // Pre-warm Chart of Accounts SEBELUM masuk $transaction (mencegah deadlock & race condition)
        await AccountingService.getOrCreateDefaultAccounts(tenantId);
        await AccountingService.resolveAccountId(tenantId, savingsAccountCode, saving.category.name);

        return prisma.$transaction(async (tx) => {
            // [GUARD 4: Re-read saldo di dalam tx untuk mencegah race condition WITHDRAWAL/ADMIN_FEE]
            const freshSaving = await tx.saving.findUnique({ where: { id: savingId } });
            if (!freshSaving) throw new Error('Rekening simpanan tidak ditemukan.');

            const currentBalance = Number(freshSaving.amount);

            // [GUARD 5: Simpanan Pokok & Wajib Business Rules]
            const code = (saving.category.code || '').toUpperCase();
            if (code === 'POKOK' && type === 'DEPOSIT' && currentBalance > 0) {
                throw new Error('Pembayaran Simpanan Pokok tidak diperbolehkan lebih dari satu kali.');
            }
            if ((code === 'POKOK' || code === 'WAJIB') && type === 'WITHDRAWAL') {
                throw new Error(`Tarik tunai tidak diperbolehkan untuk kategori Simpanan ${saving.category.name}.`);
            }

            // [GUARD 5.1: Pembatasan Maksimal 12x Iuran Wajib per Tahun Buku]
            if (code === 'WAJIB' && type === 'DEPOSIT') {
                const activeFiscalYear = await FiscalYearGuard.getActiveFiscalYear(tenantId);
                const currentYear = new Date().getFullYear();
                const startDate = activeFiscalYear?.startDate ? new Date(activeFiscalYear.startDate) : new Date(currentYear, 0, 1);
                const endDate   = activeFiscalYear?.endDate   ? new Date(activeFiscalYear.endDate)   : new Date(currentYear, 11, 31, 23, 59, 59);
                const yearLabel = activeFiscalYear?.year || currentYear;

                // Hitung total setoran DEPOSIT yang sudah berhasil di tahun buku ini
                const aggregateResult = await tx.savingTransaction.aggregate({
                    where: {
                        savingId,
                        type: 'DEPOSIT',
                        date: { gte: startDate, lte: endDate },
                    },
                    _count: { id: true },
                    _sum: { amount: true },
                });

                const depositedCount = aggregateResult._count.id || 0;
                const depositedTotalAmount = Number(aggregateResult._sum.amount || 0);
                const defaultAmount = Number(saving.category.defaultAmount || 0);

                // Batasan 12 kali setoran
                if (depositedCount >= 12) {
                    throw new Error(
                        `Simpanan Wajib untuk Tahun Buku ${yearLabel} sudah lunas penuh (12/12 bulan). ` +
                        `Kelebihan dana tidak diperkenankan masuk ke Simpanan Wajib dan disarankan disetorkan ke Simpanan Sukarela.`
                    );
                }

                // Jika kategori memiliki nominal pasti (defaultAmount > 0), batas maksimal total nominal = 12 * defaultAmount
                if (defaultAmount > 0 && (depositedTotalAmount + amount) > (defaultAmount * 12)) {
                    const remainingNominal = Math.max(0, (defaultAmount * 12) - depositedTotalAmount);
                    throw new Error(
                        `Setoran sebesar Rp ${amount.toLocaleString('id-ID')} melebihi batas maksimal Iuran Wajib Tahun Buku ${yearLabel}. ` +
                        `Sisa kewajiban maksimal tahun ini: Rp ${remainingNominal.toLocaleString('id-ID')}. ` +
                        `Kelebihan dana dapat disetorkan ke Simpanan Sukarela.`
                    );
                }
            }

            if ((type === 'WITHDRAWAL' || type === 'ADMIN_FEE') && currentBalance < amount) {
                throw new Error(
                    `Saldo tidak mencukupi. Saldo saat ini: Rp ${currentBalance.toLocaleString('id-ID')}, ` +
                    `diperlukan: Rp ${amount.toLocaleString('id-ID')}.`
                );
            }

            const txDescription = idempotencyKey 
                ? (description ? `${description} [IDEM:${idempotencyKey}]` : `[IDEM:${idempotencyKey}]`)
                : description;

            // 1. Catat SavingTransaction
            const transaction = await tx.savingTransaction.create({
                data: { savingId, amount, type, description: txDescription },
            });

            // 2. Update saldo (atomic increment/decrement)
            const increment = (type === 'DEPOSIT' || type === 'INTEREST') ? amount : -amount;
            await tx.saving.update({
                where: { id: savingId },
                data: { amount: { increment } },
            });

            // 3. Double-entry journal
            let journalItems: { accountCode: string; type: string; amount: number }[] = [];

            if (type === 'DEPOSIT') {
                journalItems = [
                    { accountCode: '1010',             type: 'DEBIT',  amount },
                    { accountCode: savingsAccountCode, type: 'CREDIT', amount },
                ];
            } else if (type === 'INTEREST') {
                journalItems = [
                    { accountCode: '5020',             type: 'DEBIT',  amount },
                    { accountCode: savingsAccountCode, type: 'CREDIT', amount },
                ];
            } else if (type === 'WITHDRAWAL') {
                journalItems = [
                    { accountCode: savingsAccountCode, type: 'DEBIT',  amount },
                    { accountCode: '1010',             type: 'CREDIT', amount },
                ];
            } else if (type === 'ADMIN_FEE') {
                journalItems = [
                    { accountCode: savingsAccountCode, type: 'DEBIT',  amount },
                    { accountCode: '5020',             type: 'CREDIT', amount },
                ];
            }

            if (journalItems.length > 0) {
                await AccountingService.createJournalEntry(
                    tenantId,
                    `${type} - ${saving.category.name} (${saving.member.memberNo})`,
                    `SAV-${transaction.id}`,
                    journalItems as any,
                    tx,
                );
            }

            // Award Points for Savings Deposit: 10 Points for every Rp 50.000 deposited
            if (type === 'DEPOSIT') {
                const pointsEarned = Math.floor(amount / 50000) * 10;
                if (pointsEarned > 0) {
                    await tx.member.update({
                        where: { id: saving.memberId },
                        data: { points: { increment: pointsEarned } },
                    });
                    await tx.coopPointTransaction.create({
                        data: {
                            tenantId,
                            memberId: saving.memberId,
                            amount: pointsEarned,
                            type: 'EARN_SAVING',
                            description: `Setoran simpanan ${saving.category.name}`,
                            referenceId: transaction.id
                        }
                    });
                }
            }

            return transaction;
        });

        if (idempotencyKey) {
            idempotencyCache.set(idempotencyKey, { result: transactionResult, timestamp: Date.now() });
        }

        return transactionResult;
    }

    /** Detail satu rekening simpanan */
    static async getSavingById(savingId: string, tenantId: string) {
        const saving = await prisma.saving.findFirst({
            where: { id: savingId, member: { tenantId } },
            include: {
                category: true,
                member: { include: MEMBER_NAME_INCLUDE },
                transactions: { orderBy: { date: 'desc' } },
            },
        });
        if (!saving) throw new Error('Rekening simpanan tidak ditemukan.');

        return {
            ...saving,
            member: { ...saving.member, name: resolveMemberName(saving.member) },
        };
    }

    /** Semua transaksi simpanan dalam tenant (dengan filter tanggal) */
    static async getTransactions(tenantId: string, options?: { startDate?: string; endDate?: string }) {
        const where: Record<string, unknown> = { saving: { member: { tenantId } } };

        if (options?.startDate || options?.endDate) {
            const dateFilter: Record<string, Date> = {};
            if (options.startDate) dateFilter.gte = new Date(options.startDate + 'T00:00:00.000Z');
            if (options.endDate)   dateFilter.lte = new Date(options.endDate   + 'T23:59:59.999Z');
            where.date = dateFilter;
        }

        const transactions = await prisma.savingTransaction.findMany({
            where,
            include: {
                saving: {
                    include: {
                        category: { select: { code: true, name: true, color: true } },
                        member:   { include: MEMBER_NAME_INCLUDE },
                    },
                },
            },
            orderBy: { date: 'desc' },
        });

        return transactions.map(t => ({
            id:            t.id,
            amount:        Number(t.amount),
            type:          t.type,
            date:          t.date,
            description:   t.description,
            savingId:      t.savingId,
            categoryCode:  t.saving.category.code,
            categoryName:  t.saving.category.name,
            categoryColor: t.saving.category.color,
            memberNo:      t.saving.member.memberNo,
            memberName:    resolveMemberName(t.saving.member),
        }));
    }

    /**
     * Insight simpanan anggota (untuk member view):
     * 1. Tren setoran total bulanan — 6 bulan terakhir (sparkline chart)
     * 2. Status iuran bulan berjalan per rekening — apakah sudah ada DEPOSIT bulan ini
     */
    static async getMemberSavingInsights(userId: string, tenantId: string) {
        // Ambil semua rekening milik user ini yang kategorinya ditampilkan ke anggota
        // Kategori yang dinonaktifkan (isActive=false) disembunyikan jika saldonya 0
        const rawSavings = await prisma.saving.findMany({
            where: {
                member: { userId, tenantId },
                category: { isVisibleToMember: true },
            },
            include: {
                category: { select: { id: true, code: true, name: true, color: true, defaultAmount: true, isMandatory: true, isWithdrawable: true, isActive: true, isVisibleToMember: true } },
            },
        });
        const savings = rawSavings.filter((s) => s.category?.isActive !== false || Number(s.amount || 0) > 0);

        if (savings.length === 0) {
            return { monthlyTrend: [], accountStatuses: [] };
        }

        const savingIds = savings.map(s => s.id);

        // ── 1. Tren bulanan: ambil semua transaksi 6 bulan terakhir ──────────
        const sixMonthsAgo = new Date();
        sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
        sixMonthsAgo.setDate(1);
        sixMonthsAgo.setHours(0, 0, 0, 0);

        const recentTxs = await prisma.savingTransaction.findMany({
            where: {
                savingId: { in: savingIds },
                date:     { gte: sixMonthsAgo },
            },
            select: { date: true, amount: true, type: true },
            orderBy: { date: 'asc' },
        });

        // Build bulan-bulan 6 terakhir
        const monthLabels: { year: number; month: number; label: string }[] = [];
        for (let i = 5; i >= 0; i--) {
            const d = new Date();
            d.setMonth(d.getMonth() - i);
            const months = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agt','Sep','Okt','Nov','Des'];
            monthLabels.push({
                year:  d.getFullYear(),
                month: d.getMonth(), // 0-indexed
                label: `${months[d.getMonth()]} ${d.getFullYear()}`,
            });
        }

        // Akumulasi net per bulan (DEPOSIT + INTEREST masuk, WITHDRAWAL + ADMIN_FEE keluar)
        const monthlyMap: Record<string, number> = {};
        monthLabels.forEach(m => { monthlyMap[`${m.year}-${m.month}`] = 0; });

        recentTxs.forEach(tx => {
            const d = new Date(tx.date);
            const key = `${d.getFullYear()}-${d.getMonth()}`;
            if (key in monthlyMap) {
                const isIn = tx.type === 'DEPOSIT' || tx.type === 'INTEREST';
                monthlyMap[key] += isIn ? Number(tx.amount) : -Number(tx.amount);
            }
        });

        const monthlyTrend = monthLabels.map(m => ({
            label:  m.label,
            amount: monthlyMap[`${m.year}-${m.month}`] ?? 0,
        }));

        // ── 2. Status iuran bulan berjalan per rekening ──────────────────────
        const now = new Date();
        const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const currentMonthEnd   = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

        const currentMonthTxs = await prisma.savingTransaction.findMany({
            where: {
                savingId: { in: savingIds },
                type:     'DEPOSIT',
                date:     { gte: currentMonthStart, lte: currentMonthEnd },
            },
            select: { savingId: true, amount: true, date: true },
        });

        const depositedThisMonth = new Set(currentMonthTxs.map(t => t.savingId));

        // Ambil data Tahun Buku Aktif untuk agregat setoran tahunan
        const { FiscalYearGuard } = await import('../fiscal-year.guard');
        const activeFiscalYear = await FiscalYearGuard.getActiveFiscalYear(tenantId);
        const currentYear = new Date().getFullYear();
        const fyStartDate = activeFiscalYear?.startDate ? new Date(activeFiscalYear.startDate) : new Date(currentYear, 0, 1);
        const fyEndDate   = activeFiscalYear?.endDate   ? new Date(activeFiscalYear.endDate)   : new Date(currentYear, 11, 31, 23, 59, 59);

        const fiscalDeposits = await prisma.savingTransaction.groupBy({
            by: ['savingId'],
            where: {
                savingId: { in: savingIds },
                type: 'DEPOSIT',
                date: { gte: fyStartDate, lte: fyEndDate },
            },
            _sum: { amount: true },
        });

        const fiscalDepositMap = new Map<string, number>();
        fiscalDeposits.forEach(fd => {
            fiscalDepositMap.set(fd.savingId, Number(fd._sum.amount || 0));
        });

        const accountStatuses = savings.map(s => {
            const code = (s.category?.code || '').toUpperCase();
            const defaultAmt = Number(s.category?.defaultAmount || 0);
            const currentBalance = Number(s.amount || 0);
            const isMandatory = s.category?.isMandatory === true;

            const isPokok = code === 'POKOK';
            const isMandatoryMonthly = !isPokok && isMandatory;
            const isVoluntary = !isPokok && !isMandatoryMonthly;
            const fyDeposit = fiscalDepositMap.get(s.id) || 0;
            const targetAnnual = (defaultAmt > 0 ? defaultAmt : 20000) * 12;
            const isFullYearPaid = isMandatoryMonthly && (fyDeposit >= targetAnnual || currentBalance >= targetAnnual);

            // Logika pelunasan:
            let isPaid = false;
            let statusText = 'Lunas';
            let obligationType: 'INITIAL_ONCE' | 'MONTHLY_MANDATORY' | 'VOLUNTARY' = 'VOLUNTARY';

            if (isPokok) {
                obligationType = 'INITIAL_ONCE';
                // Simpanan Pokok: lunas jika saldo saat ini >= defaultAmount (atau > 0 jika tidak ada defaultAmount)
                isPaid = defaultAmt > 0 ? (currentBalance >= defaultAmt) : (currentBalance > 0);
                statusText = isPaid ? 'Lunas (Setoran Awal)' : 'Belum Lunas (Setoran Awal)';
            } else if (isMandatoryMonthly) {
                obligationType = 'MONTHLY_MANDATORY';
                // Simpanan Wajib bulanan: lunas jika sudah ada DEPOSIT di bulan berjalan ATAU lunas penuh 1 tahun
                isPaid = isFullYearPaid || depositedThisMonth.has(s.id);
                statusText = isFullYearPaid 
                    ? 'Lunas Penuh (1 Tahun Buku)' 
                    : (isPaid ? 'Lunas (Bulan Ini)' : 'Belum Disetor (Bulan Ini)');
            } else {
                obligationType = 'VOLUNTARY';
                isPaid = true; // Sukarela tidak ada tagihan / tunggakan
                statusText = 'Fleksibel / Sukarela';
            }

            const txThisMonth = currentMonthTxs.find(t => t.savingId === s.id);

            return {
                savingId:           s.id,
                categoryCode:       s.category?.code  || '',
                categoryName:       s.category?.name  || 'Simpanan',
                categoryColor:      s.category?.color || null,
                defaultAmount:      defaultAmt,
                currentBalance,
                fiscalYearDepositAmount: fyDeposit,
                isFullYearPaid,
                obligationType,
                isPeriodic:         isMandatoryMonthly || isPokok,
                isMandatoryMonthly,
                isPokok,
                isPaid,
                statusText,
                depositedThisMonth: depositedThisMonth.has(s.id),
                lastDepositAmount:  txThisMonth ? Number(txThisMonth.amount) : null,
                lastDepositDate:    txThisMonth ? txThisMonth.date           : null,
            };
        });

        // ── 3. Estimasi SHU untuk anggota ────────────────────────────────────
        // Ambil konfigurasi SHU tenant
        const shuConfig = await prisma.shuConfig.findUnique({ where: { tenantId } });
        const porsiJasaModal = shuConfig ? Number(shuConfig.porsiJasaModal) : 30;

        // Total simpanan modal anggota (semua kategori yang isIncludedInShu=true)
        const modalCategories = await prisma.savingCategory.findMany({
            where: { tenantId, isIncludedInShu: true, isActive: true },
            select: { id: true },
        });
        const modalCategoryIds = modalCategories.map(c => c.id);

        const memberModalSavings = await prisma.saving.findMany({
            where: { memberId: { in: savings.map(s => s.memberId) }, categoryId: { in: modalCategoryIds } },
            select: { amount: true },
        });
        const memberTotalModal = memberModalSavings.reduce((s, sv) => s + Number(sv.amount), 0);

        // Total simpanan modal SELURUH anggota aktif (untuk menghitung proporsi)
        const allActiveMembersModal = await prisma.saving.aggregate({
            where: {
                categoryId: { in: modalCategoryIds },
                member:     { tenantId, status: 'ACTIVE' },
            },
            _sum: { amount: true },
        });
        const totalAllMembersModal = Number(allActiveMembersModal._sum.amount ?? 0);
        const memberSharePct = totalAllMembersModal > 0
            ? (memberTotalModal / totalAllMembersModal) * 100
            : 0;

        // Riwayat SHU terakhir yang sudah didistribusikan ke anggota ini
        const memberRecord = await prisma.member.findFirst({
            where: { userId, tenantId },
            select: { id: true },
        });
        let lastDistributedShu: { year: number; totalShu: number } | null = null;
        if (memberRecord) {
            const lastAlloc = await prisma.shuAllocation.findFirst({
                where: { memberId: memberRecord.id, status: 'DISTRIBUTED' },
                include: { Period: { select: { year: true } } },
                orderBy: { Period: { year: 'desc' } },
            });
            if (lastAlloc) {
                lastDistributedShu = {
                    year:     lastAlloc.Period.year,
                    totalShu: Number(lastAlloc.totalShu),
                };
            }
        }

        const shuEstimation = {
            memberTotalModal,
            totalAllMembersModal,
            memberSharePct: Math.round(memberSharePct * 100) / 100,
            porsiJasaModal,
            lastDistributedShu,
            note: 'Estimasi porsi jasa modal berdasarkan proporsi simpanan Anda terhadap total simpanan anggota.',
        };

        // ── 4. Info kontak koperasi & visibilitas SHU anggota ───────────────
        const configKeys = [
            'cooperative_name',
            'cooperative_phone',
            'cooperative_email',
            'cooperative_address',
            'cooperative_show_member_shu_estimate',
        ];
        const configs = await prisma.config.findMany({
            where: { tenant_id: tenantId, key: { in: configKeys } },
            select: { key: true, value: true },
        });
        const cfgMap = configs.reduce((acc, c) => { acc[c.key] = c.value; return acc; }, {} as Record<string, string>);
        const showShuEstimate = cfgMap['cooperative_show_member_shu_estimate'] !== 'false';

        // Ambil nama bendahara dari OrganizationalAssignment
        const bendaharaAssign = await prisma.organizationalAssignment.findFirst({
            where: { tenant_id: tenantId, is_active: true, Position: { code: 'BENDAHARA_KOPERASI' } },
            include: {
                User: {
                    include: {
                        Guru:  { select: { nama_guru: true } },
                        Siswa: { select: { nama_siswa: true } },
                    },
                },
            },
        });
        const bendaharaName = bendaharaAssign?.User?.Guru?.nama_guru
            || bendaharaAssign?.User?.Siswa?.nama_siswa
            || null;

        const coopContact = {
            name:         cfgMap['cooperative_name']  || null,
            phone:        cfgMap['cooperative_phone'] || null,
            email:        cfgMap['cooperative_email'] || null,
            address:      cfgMap['cooperative_address'] || null,
            bendahara:    bendaharaName,
        };

        return {
            monthlyTrend,
            accountStatuses,
            shuEstimation: {
                ...shuEstimation,
                showEstimate: showShuEstimate,
            },
            showShuEstimate,
            coopContact,
        };
    }

    /**
     * Koreksi / Reversal Transaksi Simpanan (Standard Akuntansi Contra-Journal)
     * Tidak menghapus record lama agar audit trail, nomor bukti, dan jurnal akuntansi tetap utuh.
     */
    static async reverseTransaction(
        tenantId: string,
        transactionId: string,
        reason: string,
        operatorUserId?: string,
    ) {
        const cleanReason = String(reason || '').trim();
        if (cleanReason.length < 3) {
            throw new Error('Alasan / catatan koreksi wajib diisi minimal 3 karakter.');
        }

        const original = await prisma.savingTransaction.findUnique({
            where: { id: transactionId },
            include: {
                saving: {
                    include: {
                        member: true,
                        category: true,
                    },
                },
            },
        });

        if (!original || !original.saving || original.saving.member?.tenantId !== tenantId) {
            throw new Error('Transaksi simpanan tidak ditemukan pada tenant ini.');
        }

        const origDesc = original.description || '';
        if (origDesc.includes('[DIBATALKAN]') || origDesc.includes('[KOREKSI/REVERSAL]')) {
            throw new Error('Transaksi ini sudah pernah dikoreksi/dibatalkan sebelumnya.');
        }

        const existingRef = await prisma.savingTransaction.findFirst({
            where: {
                savingId: original.savingId,
                description: { contains: `[REF:${original.id}]` },
            },
        });
        if (existingRef) {
            throw new Error('Transaksi ini sudah memiliki jurnal koreksi (reversal) sebelumnya.');
        }

        const amount = Number(original.amount || 0);
        if (amount <= 0) {
            throw new Error('Nominal transaksi tidak valid untuk dikoreksi.');
        }

        const { FiscalYearGuard } = await import('../fiscal-year.guard');
        await FiscalYearGuard.validateNotClosed(tenantId, new Date(), 'Koreksi / Reversal Transaksi Simpanan');

        const savingsAccountCode = original.saving.category.accountCode;
        await AccountingService.getOrCreateDefaultAccounts(tenantId);
        await AccountingService.resolveAccountId(tenantId, savingsAccountCode, original.saving.category.name);

        const isOriginalCredit = original.type === 'DEPOSIT' || original.type === 'INTEREST';
        const reversalType: TransactionType = isOriginalCredit ? 'WITHDRAWAL' : 'DEPOSIT';

        return prisma.$transaction(async (tx) => {
            const freshSaving = await tx.saving.findUnique({ where: { id: original.savingId } });
            if (!freshSaving) throw new Error('Rekening simpanan tidak ditemukan.');

            const currentBalance = Number(freshSaving.amount);
            if (isOriginalCredit && currentBalance < amount) {
                throw new Error(
                    `Saldo rekening saat ini (Rp ${currentBalance.toLocaleString('id-ID')}) tidak mencukupi untuk membatalkan setoran Rp ${amount.toLocaleString('id-ID')}.`
                );
            }

            // 1. Buat transaksi pembalik (Contra Transaction)
            const reversalDescription = `[KOREKSI/REVERSAL] ${cleanReason} [REF:${original.id}]`;
            const reversalTx = await tx.savingTransaction.create({
                data: {
                    savingId: original.savingId,
                    amount,
                    type: reversalType,
                    description: reversalDescription,
                },
            });

            // 2. Tandai transaksi asli sebagai [DIBATALKAN] tanpa menghapus baris
            await tx.savingTransaction.update({
                where: { id: original.id },
                data: {
                    description: origDesc ? `${origDesc} [DIBATALKAN]` : '[DIBATALKAN]',
                },
            });

            // 3. Perbarui saldo rekening secara atomik
            const delta = isOriginalCredit ? -amount : amount;
            await tx.saving.update({
                where: { id: original.savingId },
                data: { amount: { increment: delta } },
            });

            // 4. Buat jurnal akuntansi pembalik (Double-Entry Reversal)
            let journalItems: { accountCode: string; type: string; amount: number }[] = [];
            if (original.type === 'DEPOSIT') {
                journalItems = [
                    { accountCode: savingsAccountCode, type: 'DEBIT', amount },
                    { accountCode: '1010', type: 'CREDIT', amount },
                ];
            } else if (original.type === 'INTEREST') {
                journalItems = [
                    { accountCode: savingsAccountCode, type: 'DEBIT', amount },
                    { accountCode: '5020', type: 'CREDIT', amount },
                ];
            } else if (original.type === 'WITHDRAWAL') {
                journalItems = [
                    { accountCode: '1010', type: 'DEBIT', amount },
                    { accountCode: savingsAccountCode, type: 'CREDIT', amount },
                ];
            } else if (original.type === 'ADMIN_FEE') {
                journalItems = [
                    { accountCode: '5020', type: 'DEBIT', amount },
                    { accountCode: savingsAccountCode, type: 'CREDIT', amount },
                ];
            }

            if (journalItems.length > 0) {
                await AccountingService.createJournalEntry(
                    tenantId,
                    `Koreksi/Reversal ${original.type} - ${original.saving.category.name} (${original.saving.member.memberNo}): ${cleanReason}`,
                    `SAV-REV-${original.id}`,
                    journalItems as any,
                    tx,
                );
            }

            // 5. Tarik kembali poin loyalitas jika transaksi asli adalah DEPOSIT yang menghasilkan poin
            if (original.type === 'DEPOSIT') {
                const pointsEarned = Math.floor(amount / 50000) * 10;
                const currentPoints = Number(original.saving.member?.points || 0);
                const pointsToDeduct = Math.min(currentPoints, pointsEarned);
                if (pointsToDeduct > 0) {
                    await tx.member.update({
                        where: { id: original.saving.memberId },
                        data: { points: { decrement: pointsToDeduct } },
                    });
                    await tx.coopPointTransaction.create({
                        data: {
                            tenantId,
                            memberId: original.saving.memberId,
                            amount: -pointsToDeduct,
                            type: 'ADJUSTMENT',
                            description: `Koreksi poin akibat pembatalan setoran ${original.saving.category.name}`,
                            referenceId: reversalTx.id,
                        },
                    });
                }
            }

            return {
                reversalTransaction: reversalTx,
                originalTransactionId: original.id,
                operatorUserId,
            };
        });
    }
}
