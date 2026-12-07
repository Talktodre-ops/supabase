import { components } from 'api-types'

import {
  AUTH_JWT_SECRET,
  POSTGRES_DATABASE,
  POSTGRES_PUBLIC_HOST,
  POSTGRES_PUBLIC_PORT,
} from './constants'
import type { SelfHostedProject } from './projects'
import { assertSelfHosted } from './util'
import { PROJECT_DB_HOST, PROJECT_ENDPOINT, PROJECT_ENDPOINT_PROTOCOL } from '@/lib/constants/api'

type ProjectAppConfig = components['schemas']['ProjectSettingsResponse_Output']['app_config'] & {
  protocol?: string
}

export type ProjectSettings = components['schemas']['ProjectSettingsResponse_Output'] & {
  app_config?: ProjectAppConfig
}

/**
 * Gets self-hosted project settings
 *
 * _Only call this from server-side self-hosted code._
 */
export function getProjectSettings(
  project: Pick<SelfHostedProject, 'ref' | 'name' | 'database' | 'owner'> = {
    ref: 'default',
    name: process.env.DEFAULT_PROJECT_NAME || 'Default Project',
    database: POSTGRES_DATABASE,
    owner: 'postgres',
  }
) {
  assertSelfHosted()

  const response = {
    app_config: {
      db_schema: 'public',
      endpoint: PROJECT_ENDPOINT,
      storage_endpoint: PROJECT_ENDPOINT,
      // manually added to force the frontend to use the correct URL
      protocol: PROJECT_ENDPOINT_PROTOCOL,
    },
    cloud_provider: 'AWS',
    db_dns_name: '-',
    db_host: POSTGRES_PUBLIC_HOST ?? PROJECT_DB_HOST,
    db_ip_addr_config: 'legacy' as const,
    db_name: project.database,
    db_port: POSTGRES_PUBLIC_PORT,
    db_user: project.owner,
    inserted_at: '2021-08-02T06:40:40.646Z',
    jwt_secret: AUTH_JWT_SECRET,
    name: project.name,
    ref: project.ref,
    region: 'local',
    service_api_keys: [
      {
        api_key: process.env.SUPABASE_ANON_KEY ?? '',
        name: 'anon key',
        tags: 'anon',
      },
      {
        api_key: process.env.SUPABASE_SERVICE_KEY ?? '',
        name: 'service_role key',
        tags: 'service_role',
      },
    ],
    ssl_enforced: false,
    status: 'ACTIVE_HEALTHY',
  } satisfies ProjectSettings

  return response
}
