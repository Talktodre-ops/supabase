import { createFileRoute } from '@tanstack/react-router'

import { createApiHandlers } from '@/lib/api/apiWrapper'
import { listSelfHostedProjects, toPublicProject } from '@/lib/api/self-hosted/projects'

export const Route = createFileRoute('/api/platform/profile/')({
  server: {
    handlers: createApiHandlers({
      // Platform specific endpoint
      GET: async () =>
        Response.json({
          id: 1,
          primary_email: 'johndoe@supabase.io',
          username: 'johndoe',
          first_name: 'John',
          last_name: 'Doe',
          organizations: [
            {
              id: 1,
              name: process.env.DEFAULT_ORGANIZATION_NAME || 'Default Organization',
              slug: 'default-org-slug',
              billing_email: 'billing@supabase.co',
              projects: (await listSelfHostedProjects()).map((project) => ({
                ...toPublicProject(project),
                connectionString: '',
              })),
            },
          ],
        }),
    }),
  },
})
