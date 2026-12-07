import { CheckIcon, PlusIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'ui'

import { AppLayoutDropdownTriggerButton } from './AppLayoutDropdown'
import { sanitizeRoute } from './ProjectDropdown.utils'
import { SelfHostedNewProjectDialog } from './SelfHostedNewProjectDialog'
import { DynamicLink } from '@/components/ui/DynamicLink'
import { useProjectsInfiniteQuery } from '@/data/projects/projects-infinite-query'
import { useRoutePattern } from '@/hooks/misc/useRoutePattern'

interface SelfHostedProjectDropdownProps {
  projectRef: string | undefined
  projectName: string
}

/**
 * Self-hosted project switcher: every database in the cluster is a project, so switching keeps
 * the current page and swaps only the ref.
 */
export function SelfHostedProjectDropdown({
  projectRef,
  projectName,
}: SelfHostedProjectDropdownProps) {
  const routePattern = useRoutePattern()
  const [isNewProjectOpen, setIsNewProjectOpen] = useState(false)
  const { data, isPending, isError } = useProjectsInfiniteQuery({})

  const projects = useMemo(() => data?.pages.flatMap((page) => page.projects) ?? [], [data])

  const getHref = (ref: string) =>
    sanitizeRoute(routePattern)?.replace('$ref', ref) ?? `/project/${ref}`

  return (
    <div className="flex items-center shrink-0">
      <span
        title={projectName}
        className="text-sm text-foreground max-w-32 lg:max-w-64 truncate px-3"
      >
        {projectName}
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <AppLayoutDropdownTriggerButton aria-label="Switch project" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuLabel>Projects</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {isPending && <DropdownMenuItem disabled>Loading projects...</DropdownMenuItem>}
          {isError && <DropdownMenuItem disabled>Failed to load projects</DropdownMenuItem>}
          {projects.map((project) => (
            <DropdownMenuItem key={project.ref} asChild>
              <DynamicLink
                href={getHref(project.ref)}
                className="flex w-full items-center justify-between gap-2"
              >
                <span className="truncate">{project.name}</span>
                {project.ref === projectRef && <CheckIcon size={14} />}
              </DynamicLink>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="gap-2" onSelect={() => setIsNewProjectOpen(true)}>
            <PlusIcon size={14} strokeWidth={1.5} />
            New project
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SelfHostedNewProjectDialog open={isNewProjectOpen} onOpenChange={setIsNewProjectOpen} />
    </div>
  )
}
