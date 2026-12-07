import { createFileRoute } from '@tanstack/react-router'

import { constructHeaders } from '@/lib/api/apiHelpers'
import { createApiHandlers } from '@/lib/api/apiWrapper'
import { generateTypescriptTypes } from '@/lib/api/self-hosted/generate-types'
import { findSelfHostedProject, projectNotFoundResponse } from '@/lib/api/self-hosted/projects'
import { isStudioError } from '@/lib/errors/studio-errors'

export const Route = createFileRoute('/api/v1/projects/$ref/types/typescript')({
  server: {
    handlers: createApiHandlers(
      {
        GET: async ({ request, params }) => {
          const project = await findSelfHostedProject(params.ref)
          if (!project) return projectNotFoundResponse(params.ref)

          const headers = constructHeaders(Object.fromEntries(request.headers))

          const response = await generateTypescriptTypes({ headers, database: project.database })

          if (isStudioError(response)) {
            return Response.json({ message: response.message }, { status: response.code ?? 500 })
          }

          return Response.json({ types: response })
        },
      },
      { withAuth: true }
    ),
  },
})
