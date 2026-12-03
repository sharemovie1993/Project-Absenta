// @ts-nocheck
import { getTenantTimezone } from '@/utils/timezone.utils';
import { appLogger } from '@/utils/app-logger';
import { SavingCategoryService } from './saving-category.service';
import { requireCapability } from '@/middlewares/requireCapability';
import { z } from 'zod';
import {
    createSavingCategorySchema,
    updateSavingCategorySchema
} from '../services/cooperative-validation.schema';

const MANAGE_SAVING_CATEGORY_CAPS = [
    'cooperative.savings.types.manage',
    'cooperative.members.manage',
    'cooperative.settings.manage',
    'cooperative.savings.manage',
    'cooperative.accounting.manage',
    'cooperative.settings.view',
];

export async function savingCategoryRoutes(fastify: any) {
    // GET /cooperative/saving-categories — list semua kategori aktif (anggota & pengurus)
    fastify.get('/saving-categories', {
        preHandler: requireCapability('cooperative.dashboard.view.overview'),
    }, async (req: any, reply: any) => {
        const data = await SavingCategoryService.getCategories(req.tenantId);
        return reply.send({ success: true, data });
    });

    // GET /cooperative/saving-categories/all — termasuk nonaktif (pengurus saja)
    fastify.get('/saving-categories/all', {
        preHandler: requireCapability(MANAGE_SAVING_CATEGORY_CAPS),
    }, async (req: any, reply: any) => {
        const data = await SavingCategoryService.getAllCategories(req.tenantId);
        return reply.send({ success: true, data });
    });

    // POST /cooperative/saving-categories — tambah kategori baru
    fastify.post('/saving-categories', {
        preHandler: requireCapability(MANAGE_SAVING_CATEGORY_CAPS),
    }, async (req: any, reply: any) => {
        try {
            const parsed = createSavingCategorySchema.parse(req.body);
            const data = await SavingCategoryService.createCategory(req.tenantId, parsed);
            return reply.code(201).send({ success: true, data });
        } catch (error: any) {
        appLogger.error({ err: error }, 'Cooperative route error');
            if (error instanceof z.ZodError) {
                return reply.code(400).send({
                    success: false,
                    message: error.errors.map(e => e.message).join(', '),
                    errors: error.errors
                });
            }
            return reply.code(400).send({ success: false, message: error.message });
        }
    });

    // PUT /cooperative/saving-categories/:id — update kategori
    fastify.put('/saving-categories/:id', {
        preHandler: requireCapability(MANAGE_SAVING_CATEGORY_CAPS),
    }, async (req: any, reply: any) => {
        try {
            const parsed = updateSavingCategorySchema.parse(req.body);
            const data = await SavingCategoryService.updateCategory(req.params.id, req.tenantId, parsed);
            return reply.send({ success: true, data });
        } catch (error: any) {
        appLogger.error({ err: error }, 'Cooperative route error');
            if (error instanceof z.ZodError) {
                return reply.code(400).send({
                    success: false,
                    message: error.errors.map(e => e.message).join(', '),
                    errors: error.errors
                });
            }
            return reply.code(400).send({ success: false, message: error.message });
        }
    });

    // PATCH /cooperative/saving-categories/:id/toggle — aktif/nonaktif
    fastify.patch('/saving-categories/:id/toggle', {
        preHandler: requireCapability(MANAGE_SAVING_CATEGORY_CAPS),
    }, async (req: any, reply: any) => {
        try {
            const data = await SavingCategoryService.toggleActive(req.params.id, req.tenantId);
            return reply.send({ success: true, data });
        } catch (error: any) {
            appLogger.error({ err: error }, 'Cooperative toggle saving category error');
            return reply.code(400).send({ success: false, message: error.message });
        }
    });

    // DELETE /cooperative/saving-categories/:id — hapus kategori
    fastify.delete('/saving-categories/:id', {
        preHandler: requireCapability(MANAGE_SAVING_CATEGORY_CAPS),
    }, async (req: any, reply: any) => {
        try {
            const data = await SavingCategoryService.deleteCategory(req.params.id, req.tenantId);
            return reply.send({ success: true, message: 'Kategori simpanan berhasil dihapus', data });
        } catch (error: any) {
            appLogger.error({ err: error }, 'Cooperative delete saving category error');
            return reply.code(400).send({ success: false, message: error.message });
        }
    });

    // GET /cooperative/saving-categories/:id/enrollments — daftar peserta program simpanan (SHR / non-mandatori)
    fastify.get('/saving-categories/:id/enrollments', {
        preHandler: requireCapability([...MANAGE_SAVING_CATEGORY_CAPS, 'cooperative.savings.deposit', 'cooperative.reports.view.financial']),
    }, async (req: any, reply: any) => {
        try {
            const data = await SavingCategoryService.getProgramEnrollments(req.params.id, req.tenantId);
            return reply.send({ success: true, data });
        } catch (error: any) {
            appLogger.error({ err: error }, 'Cooperative get program enrollments error');
            return reply.code(400).send({ success: false, message: error.message });
        }
    });

    // POST /cooperative/saving-categories/:id/enrollments — daftarkan / update komitmen peserta program simpanan
    fastify.post('/saving-categories/:id/enrollments', {
        preHandler: requireCapability([...MANAGE_SAVING_CATEGORY_CAPS, 'cooperative.savings.deposit']),
    }, async (req: any, reply: any) => {
        try {
            const schema = z.object({
                enrollments: z.array(z.object({
                    memberId: z.string().min(1),
                    monthlyCommitment: z.coerce.number().positive('Nominal komitmen harus lebih dari 0'),
                })).min(1, 'Pilih minimal 1 anggota'),
            });
            const parsed = schema.parse(req.body);
            const data = await SavingCategoryService.upsertProgramEnrollments(req.params.id, req.tenantId, parsed.enrollments);
            return reply.send({
                success: true,
                message: `Berhasil menyimpan komitmen potongan untuk ${data.processedCount} peserta.`,
                data,
            });
        } catch (error: any) {
            appLogger.error({ err: error }, 'Cooperative upsert program enrollments error');
            if (error instanceof z.ZodError) {
                return reply.code(400).send({
                    success: false,
                    message: error.errors.map(e => e.message).join(', '),
                    errors: error.errors,
                });
            }
            return reply.code(400).send({ success: false, message: error.message });
        }
    });

    // DELETE /cooperative/saving-categories/:id/enrollments/:memberId — hentikan keikutsertaan potongan rutin anggota
    fastify.delete('/saving-categories/:id/enrollments/:memberId', {
        preHandler: requireCapability([...MANAGE_SAVING_CATEGORY_CAPS, 'cooperative.savings.deposit']),
    }, async (req: any, reply: any) => {
        try {
            const data = await SavingCategoryService.removeProgramEnrollment(req.params.id, req.params.memberId, req.tenantId);
            return reply.send({
                success: true,
                message: 'Keikutsertaan potongan gaji rutin anggota berhasil dihentikan (saldo tetap aman).',
                data,
            });
        } catch (error: any) {
            appLogger.error({ err: error }, 'Cooperative remove program enrollment error');
            return reply.code(400).send({ success: false, message: error.message });
        }
    });
}
