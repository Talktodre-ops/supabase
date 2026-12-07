import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { SubmitHandler, useForm } from 'react-hook-form'
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogSection,
  DialogSectionSeparator,
  DialogTitle,
  Form,
  FormControl,
  FormField,
  Input,
  Switch,
} from 'ui'
import { Admonition } from 'ui-patterns/Admonition'
import { Input as CopyableInput } from 'ui-patterns/DataInputs/Input'
import { FormItemLayout } from 'ui-patterns/form/FormItemLayout/FormItemLayout'
import { FormLayout } from 'ui-patterns/form/Layout/FormLayout'
import z from 'zod'

import { DynamicLink } from '@/components/ui/DynamicLink'
import {
  useSelfHostedProjectCreateMutation,
  type SelfHostedProjectCreateData,
} from '@/data/projects/self-hosted-project-create-mutation'

const FormSchema = z.object({
  name: z
    .string()
    .trim()
    .regex(
      /^[a-z][a-z0-9_]{0,62}$/,
      'Use lowercase letters, numbers and underscores, starting with a letter.'
    ),
  enablePostgis: z.boolean(),
})

type FormValues = z.infer<typeof FormSchema>

interface SelfHostedNewProjectDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function SelfHostedNewProjectDialog({
  open,
  onOpenChange,
}: SelfHostedNewProjectDialogProps) {
  const [created, setCreated] = useState<SelfHostedProjectCreateData>()

  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { name: '', enablePostgis: false },
  })

  const {
    mutate: createProject,
    isPending,
    error,
    reset,
  } = useSelfHostedProjectCreateMutation({
    onSuccess: (data) => setCreated(data),
  })

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      form.reset()
      reset()
      setCreated(undefined)
    }
    onOpenChange(isOpen)
  }

  const handleSubmit: SubmitHandler<FormValues> = (values) => createProject(values)

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="medium" aria-describedby={undefined}>
        {created === undefined ? (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSubmit)}>
              <DialogHeader>
                <DialogTitle>New project</DialogTitle>
              </DialogHeader>
              <DialogSectionSeparator />
              <DialogSection className="flex flex-col gap-y-4">
                <p className="text-sm text-foreground-light">
                  Creates a database and a login role with the same name. The role can only connect
                  to its own database.
                </p>
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItemLayout layout="vertical" label="Name">
                      <FormControl>
                        <Input {...field} placeholder="my_project" autoComplete="off" />
                      </FormControl>
                    </FormItemLayout>
                  )}
                />
                <FormField
                  control={form.control}
                  name="enablePostgis"
                  render={({ field }) => (
                    <FormItemLayout
                      layout="flex-row-reverse"
                      label="Enable PostGIS"
                      description="Installs the extension now. The project role can also add it later with create extension postgis."
                    >
                      <FormControl>
                        <Switch checked={field.value} onCheckedChange={field.onChange} />
                      </FormControl>
                    </FormItemLayout>
                  )}
                />
                {error && (
                  <Admonition type="destructive" title="Could not create project">
                    {error.message}
                  </Admonition>
                )}
              </DialogSection>
              <DialogFooter>
                <Button disabled={isPending} onClick={() => handleOpenChange(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={isPending}>
                  Create project
                </Button>
              </DialogFooter>
            </form>
          </Form>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Project {created.db_name} created</DialogTitle>
            </DialogHeader>
            <DialogSectionSeparator />
            <DialogSection className="flex flex-col gap-y-4">
              <Admonition type="warning" title="Copy the password now">
                It is not stored anywhere and will not be shown again.
              </Admonition>
              <FormLayout layout="vertical" label="Connection string">
                <CopyableInput readOnly copy value={created.connection_string} />
              </FormLayout>
              <FormLayout layout="vertical" label="Password">
                <CopyableInput readOnly copy value={created.db_password} />
              </FormLayout>
              <p className="text-sm text-foreground-light">
                Host {created.db_host}, port {created.db_port}, database and user {created.db_user}.
              </p>
            </DialogSection>
            <DialogFooter>
              <Button variant="primary" asChild>
                <DynamicLink
                  href={`/project/${created.ref}`}
                  onClick={() => handleOpenChange(false)}
                >
                  Open project
                </DynamicLink>
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
