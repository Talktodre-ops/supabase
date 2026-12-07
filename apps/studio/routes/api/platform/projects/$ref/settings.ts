import { createFileRoute } from '@tanstack/react-router'

import { createApiHandlers } from '@/lib/api/apiWrapper'
import { findSelfHostedProject, projectNotFoundResponse } from '@/lib/api/self-hosted/projects'
import { getProjectSettings } from '@/lib/api/self-hosted/settings'

export const Route = createFileRoute('/api/platform/projects/$ref/settings')({
  server: {
    handlers: createApiHandlers({
      GET: async ({ params }) => {
        const project = await findSelfHostedProject(params.ref)
        if (!project) return projectNotFoundResponse(params.ref)

        return Response.json(getProjectSettings(project))
      },
    }),
  },
})
