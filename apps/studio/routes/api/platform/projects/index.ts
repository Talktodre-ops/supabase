import { createFileRoute } from '@tanstack/react-router'
import z from 'zod'

import { parseJsonBody } from '@/lib/api/apiHelpers'
import { createApiHandlers } from '@/lib/api/apiWrapper'
import {
  createSelfHostedProject,
  listSelfHostedProjects,
  toPublicProject,
} from '@/lib/api/self-hosted/projects'

const createProjectBodySchema = z.object({
  name: z.string().trim(),
  enable_postgis: z.boolean().default(false),
})

export const Route = createFileRoute('/api/platform/projects/')({
  server: {
    handlers: createApiHandlers({
      // Platform specific endpoint
      GET: async ({ request }) => {
        const projects = (await listSelfHostedProjects()).map(toPublicProject)

        // Version 2 callers (the projects infinite query) expect the paginated shape.
        if (request.headers.get('Version') === '2') {
          return Response.json({
            projects,
            pagination: { count: projects.length, limit: projects.length, offset: 0 },
          })
        }
        return Response.json(projects)
      },
      POST: async ({ request }) => {
        const parsed = createProjectBodySchema.safeParse(await parseJsonBody(request))
        if (!parsed.success) {
          return Response.json({ message: 'A project name is required.' }, { status: 400 })
        }

        const result = await createSelfHostedProject({
          name: parsed.data.name,
          enablePostgis: parsed.data.enable_postgis,
        })
        if (!result.ok) {
          return Response.json({ message: result.message }, { status: result.status })
        }

        const { ok: _ok, ...created } = result
        return Response.json(created, { status: 201 })
      },
    }),
  },
})
