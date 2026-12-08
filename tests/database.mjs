import { readdir, readFile } from "node:fs/promises";

// Supabase-specific roles, Auth columns and Realtime publication used by the migrations.
// pg_cron/pg_net are host facilities and must never be called by this offline fixture.
export async function migrate(exec) {
  await exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    grant usage on schema public, auth to authenticated, anon, service_role;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb,
      email_confirmed_at timestamptz,deleted_at timestamptz,is_sso_user boolean default false);
    create publication supabase_realtime;
    alter default privileges in schema public grant all on tables to authenticated, anon, service_role;
  `);
  for (const file of (await readdir("supabase/migrations")).sort()) {
    if (!file.endsWith(".sql") || /^2026030823(0955|1026)_/.test(file)) {
      continue;
    }
    const sql = await readFile("supabase/migrations/" + file, "utf8");
    try {
      await exec(sql);
    } catch (e) {
      throw new Error(file + " — " + e.message);
    }
  }
}
