import { randomBytes } from 'node:crypto'
import { ident, literal, safeSql } from '@supabase/pg-meta'

import {
  POSTGRES_DATABASE,
  POSTGRES_PUBLIC_HOST,
  POSTGRES_PUBLIC_PORT,
  POSTGRES_USER_READ_ONLY,
  POSTGRES_USER_READ_WRITE,
} from './constants'
import { executeQuery } from './query'
import { assertSelfHosted } from './util'
import { DEFAULT_PROJECT, PROJECT_DB_HOST } from '@/lib/constants/api'

// Every connectable, non-template database in the cluster is exposed as a project whose ref is
// the database name. The cluster's main database keeps the `default` ref so existing
// `/project/default` links and redirects keep working.

export type SelfHostedProject = typeof DEFAULT_PROJECT & { database: string; owner: string }

// Refs end up in URLs and connection strings, so only plain lowercase names are exposed.
const PROJECT_REF_PATTERN = /^[a-z0-9][a-z0-9_-]{0,62}$/

// New projects double as role names, so they are stricter: no hyphens, no leading digit.
const NEW_PROJECT_NAME_PATTERN = /^[a-z][a-z0-9_]{0,62}$/

const RESERVED_PROJECT_NAMES = new Set([
  DEFAULT_PROJECT.ref,
  POSTGRES_DATABASE,
  POSTGRES_USER_READ_WRITE,
  POSTGRES_USER_READ_ONLY,
  'postgres',
  'public',
  'template0',
  'template1',
])

const CACHE_TTL_MS = 5_000

let cache: { expiresAt: number; projects: SelfHostedProject[] } | undefined

function toProject(database: string, owner: string, index: number): SelfHostedProject {
  if (database === POSTGRES_DATABASE) return { ...DEFAULT_PROJECT, database, owner }
  return {
    ...DEFAULT_PROJECT,
    id: DEFAULT_PROJECT.id + index + 1,
    ref: database,
    name: database,
    database,
    owner,
  }
}

export async function listSelfHostedProjects(): Promise<SelfHostedProject[]> {
  assertSelfHosted()

  if (cache && cache.expiresAt > Date.now()) return cache.projects

  const { data, error } = await executeQuery<{ datname: string; owner: string }>({
    query: safeSql`
      select datname, pg_get_userbyid(datdba) as owner
      from pg_database
      where datallowconn and not datistemplate
      order by datname
    `,
    readOnly: true,
  })

  if (error) throw error

  const main = data.find((row) => row.datname === POSTGRES_DATABASE)
  const others = data.filter(
    (row) =>
      row.datname !== POSTGRES_DATABASE &&
      row.datname !== DEFAULT_PROJECT.ref &&
      PROJECT_REF_PATTERN.test(row.datname)
  )

  const projects = [
    toProject(POSTGRES_DATABASE, main?.owner ?? POSTGRES_USER_READ_WRITE, 0),
    ...others.map((row, index) => toProject(row.datname, row.owner, index)),
  ]
  cache = { expiresAt: Date.now() + CACHE_TTL_MS, projects }
  return projects
}

/**
 * Resolves a project ref from a URL to its project, or `undefined` when no database backs it.
 * The ref is only ever matched against the discovered list, never interpolated directly.
 */
export async function findSelfHostedProject(
  ref: string | undefined
): Promise<SelfHostedProject | undefined> {
  if (ref === undefined || !PROJECT_REF_PATTERN.test(ref)) return undefined
  const projects = await listSelfHostedProjects()
  return projects.find((project) => project.ref === ref)
}

export function projectNotFoundResponse(ref: string | undefined) {
  return Response.json({ message: `Project ${ref ?? ''} not found` }, { status: 404 })
}

export function toPublicProject({
  database: _database,
  owner: _owner,
  ...project
}: SelfHostedProject) {
  return project
}

/** Host and port apps outside the Studio container use to reach Postgres. */
export function getPublicDatabaseAddress() {
  return { host: POSTGRES_PUBLIC_HOST ?? PROJECT_DB_HOST, port: POSTGRES_PUBLIC_PORT }
}

export type CreateSelfHostedProjectResult =
  | {
      ok: true
      ref: string
      db_name: string
      db_user: string
      db_password: string
      db_host: string
      db_port: number
      connection_string: string
    }
  | { ok: false; status: 400 | 409 | 500; message: string }

/**
 * Creates a project: an owner role with a generated password, and a database only that role
 * (and the superuser) can connect to. The password is returned once and not stored.
 */
export async function createSelfHostedProject({
  name,
  enablePostgis,
}: {
  name: string
  enablePostgis: boolean
}): Promise<CreateSelfHostedProjectResult> {
  assertSelfHosted()

  if (!NEW_PROJECT_NAME_PATTERN.test(name) || name.startsWith('pg_')) {
    return {
      ok: false,
      status: 400,
      message:
        'Use lowercase letters, numbers and underscores, starting with a letter (max 63 characters).',
    }
  }
  if (RESERVED_PROJECT_NAMES.has(name)) {
    return { ok: false, status: 400, message: `"${name}" is reserved.` }
  }

  const { data: existing, error: lookupError } = await executeQuery<{ taken: boolean }>({
    query: safeSql`
      select exists (select 1 from pg_roles where rolname = ${literal(name)})
        or exists (select 1 from pg_database where datname = ${literal(name)}) as taken
    `,
  })
  if (lookupError) return { ok: false, status: 500, message: lookupError.message }
  if (existing[0]?.taken) {
    return { ok: false, status: 409, message: `A role or database named "${name}" already exists.` }
  }

  const password = randomBytes(24).toString('hex')
  const role = ident(name)

  // CREATE DATABASE cannot run inside a transaction, and pg-meta wraps a multi-statement query
  // in one, so each step is its own call. A failure part way rolls back what was created.
  const steps = [
    {
      database: undefined,
      // Matches stack-create-project: CREATEROLE and BYPASSRLS let apps that use row-level
      // security make their own restricted roles. Since Postgres 16 CREATEROLE only reaches
      // roles this role created, so other projects stay out of reach.
      query: safeSql`
        create role ${role} login createdb createrole bypassrls password ${literal(password)};
        alter role ${role} set createrole_self_grant = 'set, inherit';
      `,
    },
    { database: undefined, query: safeSql`create database ${role} owner ${role}` },
    {
      database: name,
      // Studio connects as the superuser, so anything made in its editors is owned by it.
      // Default privileges keep those objects usable by the project's own role.
      query: safeSql`
        revoke all on database ${role} from public;
        grant connect on database ${role} to ${ident(POSTGRES_USER_READ_ONLY)};
        alter default privileges for role ${ident(POSTGRES_USER_READ_WRITE)} grant all on tables to ${role};
        alter default privileges for role ${ident(POSTGRES_USER_READ_WRITE)} grant all on sequences to ${role};
        alter default privileges for role ${ident(POSTGRES_USER_READ_WRITE)} grant all on functions to ${role};
        alter default privileges for role ${ident(POSTGRES_USER_READ_WRITE)} grant all on types to ${role};
        alter default privileges for role ${ident(POSTGRES_USER_READ_WRITE)} grant usage, create on schemas to ${role};
      `,
    },
    ...(enablePostgis
      ? [{ database: name, query: safeSql`create extension if not exists postgis` }]
      : []),
  ]

  for (const [index, step] of steps.entries()) {
    const { error } = await executeQuery({ query: step.query, database: step.database })
    if (!error) continue

    if (index >= 2) await executeQuery({ query: safeSql`drop database if exists ${role}` })
    if (index >= 1) await executeQuery({ query: safeSql`drop role if exists ${role}` })
    return { ok: false, status: 500, message: error.message }
  }

  cache = undefined

  const { host, port } = getPublicDatabaseAddress()
  return {
    ok: true,
    ref: name,
    db_name: name,
    db_user: name,
    db_password: password,
    db_host: host,
    db_port: port,
    connection_string: `postgresql://${name}:${password}@${host}:${port}/${name}`,
  }
}
