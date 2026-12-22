import { TemplateSuratController } from '../controllers/template-surat.controller';
import { requireCapability } from '../../../middlewares/requireCapability';
import { determineDataScope } from '@/middlewares/dataScope';

export async function templateSuratRoutes(fastify: any) {
  const canReadTemplate = [
    'correspondence.template.view',
    'correspondence.template.manage',
    'correspondence.outbox.view',
    'correspondence.outbox.manage',
  ];

  // Daftar variabel sistem (referensi untuk UI builder)
  fastify.get('/system-variables', {
    preHandler: [requireCapability(canReadTemplate), determineDataScope()]
  }, TemplateSuratController.getSystemVariables);

  // CRUD Template
  fastify.get('/', {
    preHandler: [requireCapability(canReadTemplate), determineDataScope()]
  }, TemplateSuratController.getAll);

  fastify.get('/:id', {
    preHandler: [requireCapability(canReadTemplate), determineDataScope()]
  }, TemplateSuratController.getById);

  fastify.post('/', {
    preHandler: [requireCapability('correspondence.template.manage'), determineDataScope()]
  }, TemplateSuratController.create);

  fastify.put('/:id', {
    preHandler: [requireCapability('correspondence.template.manage'), determineDataScope()]
  }, TemplateSuratController.update);

  fastify.delete('/:id', {
    preHandler: [requireCapability('correspondence.template.manage'), determineDataScope()]
  }, TemplateSuratController.delete);

  // Render template dengan variabel
  fastify.post('/render', {
    preHandler: [requireCapability(canReadTemplate), determineDataScope()]
  }, TemplateSuratController.render);

  // Seed bank template surat sekolah siap pakai
  fastify.post('/seed-defaults', {
    preHandler: [requireCapability('correspondence.template.manage'), determineDataScope()]
  }, TemplateSuratController.seedDefaults);
}
