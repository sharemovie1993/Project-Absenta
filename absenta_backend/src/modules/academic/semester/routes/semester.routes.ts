import { semesterController } from '../controllers/semester.controller';
import { requireCapability } from '../../../../middlewares/requireCapability';
import { determineDataScope } from '@/middlewares/dataScope';

export default async function semesterRoutes(fastify: any) {
  fastify.get(
    '/',
    {
      preHandler: [requireCapability('academic.semesters.view.list'), determineDataScope()]
    },
    async (request: any, reply: any) => {
      return semesterController.getAllSemester(request, reply);
    }
  );

  fastify.get(
    '/active',
    {
      preHandler: [requireCapability('academic.semesters.view.list'), determineDataScope()]
    },
    async (request: any, reply: any) => {
      return semesterController.getActiveSemester(request, reply);
    }
  );

  fastify.get(
    '/transition/precheck',
    {
      preHandler: [requireCapability('academic.semesters.view.list'), determineDataScope()]
    },
    async (request: any, reply: any) => {
      return semesterController.getTransitionPrecheck(request, reply);
    }
  );

  fastify.get(
    '/transition/precheck-details',
    {
      preHandler: [requireCapability('academic.semesters.view.list'), determineDataScope()]
    },
    async (request: any, reply: any) => {
      return semesterController.getTransitionPrecheckDetails(request, reply);
    }
  );

  fastify.post(
    '/transition/execute',
    {
      preHandler: [requireCapability('academic.semesters.update'), determineDataScope()]
    },
    async (request: any, reply: any) => {
      return semesterController.executeTransition(request, reply);
    }
  );

  fastify.post(
    '/transition/close-open-sessions',
    {
      preHandler: [requireCapability('academic.semesters.update'), determineDataScope()]
    },
    async (request: any, reply: any) => {
      return semesterController.closeTransitionOpenSessions(request, reply);
    }
  );

  fastify.get(
    '/tahun-pelajaran/:tahunPelajaranId',
    {
      preHandler: [requireCapability('academic.semesters.view.list'), determineDataScope()]
    },
    async (request: any, reply: any) => {
      return semesterController.getSemesterByTahunPelajaran(request, reply);
    }
  );

  fastify.get(
    '/:id',
    {
      preHandler: [requireCapability(['academic.semesters.view.detail', 'academic.semesters.view.list']), determineDataScope()]
    },
    async (request: any, reply: any) => {
      return semesterController.getSemesterById(request, reply);
    }
  );

  fastify.post(
    '/',
    {
      preHandler: [requireCapability('academic.semesters.create'), determineDataScope()]
    },
    async (request: any, reply: any) => {
      return semesterController.createSemester(request, reply);
    }
  );

  fastify.put(
    '/:id',
    {
      preHandler: [requireCapability('academic.semesters.update'), determineDataScope()]
    },
    async (request: any, reply: any) => {
      return semesterController.updateSemester(request, reply);
    }
  );

  fastify.put(
    '/:id/activate',
    {
      preHandler: [requireCapability('academic.semesters.update'), determineDataScope()]
    },
    async (request: any, reply: any) => {
      return semesterController.setActiveSemester(request, reply);
    }
  );

  fastify.put(
    '/:id/deactivate',
    {
      preHandler: [requireCapability('academic.semesters.update'), determineDataScope()]
    },
    async (request: any, reply: any) => {
      return semesterController.deactivateSemester(request, reply);
    }
  );

  fastify.delete(
    '/:id',
    {
      preHandler: [requireCapability('academic.semesters.delete'), determineDataScope()]
    },
    async (request: any, reply: any) => {
      return semesterController.deleteSemester(request, reply);
    }
  );
}
