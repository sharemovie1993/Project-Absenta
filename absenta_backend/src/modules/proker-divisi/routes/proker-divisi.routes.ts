import { prokerDivisiController } from '../controllers/proker-divisi.controller';

export async function prokerDivisiRoutes(fastify: any) {
  fastify.get('/', prokerDivisiController.getList.bind(prokerDivisiController));
  fastify.post('/', prokerDivisiController.create.bind(prokerDivisiController));
  fastify.post('/batch', prokerDivisiController.createBatch.bind(prokerDivisiController));
  fastify.put('/:id', prokerDivisiController.update.bind(prokerDivisiController));
  fastify.post('/:id/submit', prokerDivisiController.submit.bind(prokerDivisiController));
  fastify.post('/:id/review', prokerDivisiController.review.bind(prokerDivisiController));
  fastify.delete('/:id', prokerDivisiController.remove.bind(prokerDivisiController));
}
