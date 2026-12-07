import { useMutation, useQueryClient } from '@tanstack/react-query'

import { INFINITE_PROJECTS_KEY_PREFIX } from './keys'
import { fetchPost } from '@/data/fetchers'
import { API_URL } from '@/lib/constants'
import { isStudioError, type StudioError } from '@/lib/errors/studio-errors'
import type { UseCustomMutationOptions } from '@/types'

export type SelfHostedProjectCreateVariables = {
  name: string
  enablePostgis: boolean
}

export type SelfHostedProjectCreateData = {
  ref: string
  db_name: string
  db_user: string
  db_password: string
  db_host: string
  db_port: number
  connection_string: string
}

// Self-hosted only: the platform create endpoint takes a different body and is typed in
// api-types, so this goes through the untyped fetcher.
export async function createSelfHostedProject({
  name,
  enablePostgis,
}: SelfHostedProjectCreateVariables) {
  const response = await fetchPost<SelfHostedProjectCreateData>(`${API_URL}/platform/projects`, {
    name,
    enable_postgis: enablePostgis,
  })
  if (isStudioError(response)) throw response
  return response
}

export const useSelfHostedProjectCreateMutation = ({
  onSuccess,
  ...options
}: Omit<
  UseCustomMutationOptions<
    SelfHostedProjectCreateData,
    StudioError,
    SelfHostedProjectCreateVariables
  >,
  'mutationFn'
> = {}) => {
  const queryClient = useQueryClient()

  return useMutation<SelfHostedProjectCreateData, StudioError, SelfHostedProjectCreateVariables>({
    mutationFn: createSelfHostedProject,
    async onSuccess(data, variables, context) {
      await queryClient.invalidateQueries({ queryKey: [INFINITE_PROJECTS_KEY_PREFIX] })
      await onSuccess?.(data, variables, context)
    },
    ...options,
  })
}
