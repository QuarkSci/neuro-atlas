/** A throwaway Postgres with what the migration expects of Supabase (auth.users, the API roles). For the server's tests. */
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const BIN = process.env.PG_BIN ?? '/opt/homebrew/opt/postgresql@16/bin'

export function database(port) {
  const dir = mkdtempSync(path.join(tmpdir(), 'na-pg-'))
  const run = (cmd, args) => execFileSync(path.join(BIN, cmd), args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } })
  run('initdb', ['-D', dir, '-U', 'postgres', '-A', 'trust', '--no-sync'])
  run('pg_ctl', ['-D', dir, '-w', '-l', `${dir}/log`, '-o', `-p ${port} -k ${dir} -c listen_addresses='' -F`, 'start'])
  const args = ['-h', dir, '-p', String(port), '-U', 'postgres', '-qAtX', '-v', 'ON_ERROR_STOP=1']
  const sql = (q) => run('psql', [...args, '-c', q]).trim()
  /** The same without waiting, so several can run at once. */
  const later = (q) =>
    new Promise((ok, no) => {
      const p = spawn(path.join(BIN, 'psql'), [...args, '-c', q], { env: { ...process.env, LC_ALL: 'C' } })
      let out = ''
      let err = ''
      p.stdout.on('data', (d) => (out += d))
      p.stderr.on('data', (d) => (err += d))
      p.on('close', (c) => (c ? no(new Error(err)) : ok(out.trim())))
    })
  sql(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users (id uuid primary key, email text); grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role`)
  run('psql', [...args, '-1', '-f', new URL('../supabase/migrations/0001_atlas_ai.sql', import.meta.url).pathname])
  const close = () => {
    try {
      run('pg_ctl', ['-D', dir, '-m', 'immediate', 'stop'])
    } catch {}
    rmSync(dir, { recursive: true, force: true })
  }
  return { sql, later, close }
}
