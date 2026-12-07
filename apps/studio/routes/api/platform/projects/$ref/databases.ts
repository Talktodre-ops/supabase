import { createFileRoute } from '@tanstack/react-router'

import { createApiHandlers } from '@/lib/api/apiWrapper'
import {
  findSelfHostedProject,
  getPublicDatabaseAddress,
  projectNotFoundResponse,
} from '@/lib/api/self-hosted/projects'
import { PROJECT_REST_URL } from '@/lib/constants/api'

export const Route = createFileRoute('/api/platform/projects/$ref/databases')({
  server: {
    handlers: createApiHandlers({
      GET: async ({ params }) => {
        const project = await findSelfHostedProject(params.ref)
        if (!project) return projectNotFoundResponse(params.ref)

        const { host, port } = getPublicDatabaseAddress()

        return Response.json([
          {
            cloud_provider: 'localhost',
            connectionString: '',
            connection_string_read_only: '',
            db_host: host,
            db_name: project.database,
            db_port: port,
            db_user: project.owner,
            identifier: project.ref,
            inserted_at: '',
            region: 'local',
            restUrl: PROJECT_REST_URL,
            size: '',
            status: 'ACTIVE_HEALTHY',
          },
        ])
      },
    }),
  },
})
