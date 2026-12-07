import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./util', () => ({ assertSelfHosted: vi.fn() }))
vi.mock('./query', () => ({ executeQuery: vi.fn() }))

const databases = (...names: string[]) => ({
  data: names.map((datname) => ({ datname, owner: datname === 'postgres' ? 'postgres' : datname })),
  error: undefined,
})

const ok = (data: unknown[] = []) => ({ data, error: undefined })
const fail = (message: string) => ({ data: undefined, error: new Error(message) })

describe('api/self-hosted/projects', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  async function load(rows: ReturnType<typeof databases>) {
    const query = await import('./query')
    vi.mocked(query.executeQuery).mockResolvedValue(rows as never)
    return import('./projects')
  }

  it('maps the main database to the default ref and every other database to its name', async () => {
    const { listSelfHostedProjects } = await load(databases('inventory', 'blog', 'postgres'))

    const projects = await listSelfHostedProjects()

    expect(projects.map((p) => [p.ref, p.database])).toEqual([
      ['default', 'postgres'],
      ['inventory', 'inventory'],
      ['blog', 'blog'],
    ])
    expect(new Set(projects.map((p) => p.id)).size).toBe(projects.length)
  })

  it('hides databases whose names are not safe refs', async () => {
    const { listSelfHostedProjects } = await load(
      databases('postgres', 'Mixed', 'has space', 'semi;colon', 'default', 'ok_name')
    )

    const refs = (await listSelfHostedProjects()).map((p) => p.ref)

    expect(refs).toEqual(['default', 'ok_name'])
  })

  it('resolves only refs that exist in the cluster', async () => {
    const { findSelfHostedProject } = await load(databases('postgres', 'inventory'))

    expect((await findSelfHostedProject('inventory'))?.database).toBe('inventory')
    expect((await findSelfHostedProject('default'))?.database).toBe('postgres')
    expect(await findSelfHostedProject('postgres')).toBeUndefined()
    expect(await findSelfHostedProject('missing')).toBeUndefined()
    expect(await findSelfHostedProject("inventory'; drop table x; --")).toBeUndefined()
    expect(await findSelfHostedProject(undefined)).toBeUndefined()
  })

  it('surfaces a failed database listing instead of returning no projects', async () => {
    const query = await import('./query')
    vi.mocked(query.executeQuery).mockResolvedValue({
      data: undefined,
      error: new Error('connection refused'),
    } as never)
    const { listSelfHostedProjects } = await import('./projects')

    await expect(listSelfHostedProjects()).rejects.toThrow('connection refused')
  })

  describe('createSelfHostedProject', () => {
    async function loadCreate(...results: unknown[]) {
      const query = await import('./query')
      const mock = vi.mocked(query.executeQuery)
      mock.mockReset()
      for (const result of results) mock.mockResolvedValueOnce(result as never)
      const { createSelfHostedProject } = await import('./projects')
      return { createSelfHostedProject, mock }
    }

    it.each([
      'Upper',
      '1starts_with_digit',
      'has-hyphen',
      'pg_internal',
      'default',
      'postgres',
      '',
    ])('rejects %j without touching the database', async (name) => {
      const { createSelfHostedProject, mock } = await loadCreate()

      const result = await createSelfHostedProject({ name, enablePostgis: false })

      expect(result).toMatchObject({ ok: false, status: 400 })
      expect(mock).not.toHaveBeenCalled()
    })

    it('refuses a name already used by a role or database', async () => {
      const { createSelfHostedProject, mock } = await loadCreate(ok([{ taken: true }]))

      const result = await createSelfHostedProject({ name: 'inventory', enablePostgis: false })

      expect(result).toMatchObject({ ok: false, status: 409 })
      expect(mock).toHaveBeenCalledTimes(1)
    })

    it('creates the role, database and grants, and returns the password once', async () => {
      const { createSelfHostedProject, mock } = await loadCreate(
        ok([{ taken: false }]),
        ok(),
        ok(),
        ok()
      )

      const result = await createSelfHostedProject({ name: 'shop', enablePostgis: false })

      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.db_password).toMatch(/^[0-9a-f]{48}$/)
      expect(result.connection_string).toBe(
        `postgresql://shop:${result.db_password}@${result.db_host}:${result.db_port}/shop`
      )
      const queries = mock.mock.calls.map(([options]) => options)
      expect(queries[1].query).toContain(
        'create role shop login createdb createrole bypassrls password'
      )
      expect(queries[1].query).toContain(
        "alter role shop set createrole_self_grant = 'set, inherit'"
      )
      expect(queries[2].query).toContain('create database shop owner shop')
      expect(queries[3]).toMatchObject({ database: 'shop' })
      expect(queries[3].query).toContain('alter default privileges')
    })

    it('installs PostGIS in the new database when asked', async () => {
      const { createSelfHostedProject, mock } = await loadCreate(
        ok([{ taken: false }]),
        ok(),
        ok(),
        ok(),
        ok()
      )

      await createSelfHostedProject({ name: 'maps', enablePostgis: true })

      expect(mock.mock.calls[4][0]).toMatchObject({ database: 'maps' })
      expect(mock.mock.calls[4][0].query).toContain('create extension if not exists postgis')
    })

    it('drops the role when the database cannot be created', async () => {
      const { createSelfHostedProject, mock } = await loadCreate(
        ok([{ taken: false }]),
        ok(),
        fail('disk full'),
        ok()
      )

      const result = await createSelfHostedProject({ name: 'shop', enablePostgis: false })

      expect(result).toMatchObject({ ok: false, status: 500, message: 'disk full' })
      const last = mock.mock.calls.at(-1)![0].query
      expect(last).toContain('drop role if exists shop')
      expect(mock.mock.calls.some(([options]) => options.query.includes('drop database'))).toBe(
        false
      )
    })

    it('drops the database and role when a later step fails', async () => {
      const { createSelfHostedProject, mock } = await loadCreate(
        ok([{ taken: false }]),
        ok(),
        ok(),
        ok(),
        fail('could not open extension control file'),
        ok(),
        ok()
      )

      const result = await createSelfHostedProject({ name: 'maps', enablePostgis: true })

      expect(result).toMatchObject({ ok: false, status: 500 })
      const cleanup = mock.mock.calls.slice(-2).map(([options]) => options.query)
      expect(cleanup[0]).toContain('drop database if exists maps')
      expect(cleanup[1]).toContain('drop role if exists maps')
    })
  })
})
