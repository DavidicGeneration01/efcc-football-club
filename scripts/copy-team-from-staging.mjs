import { createClient } from "@supabase/supabase-js";

const env = process.env;
const need = ["STAGING_URL", "STAGING_KEY", "MAIN_URL", "MAIN_KEY", "MAIN_ADMIN_ID"];
const missing = need.filter(k => !env[k]);
if (missing.length) {
  console.error("Missing environment variables: " + missing.join(", "));
  process.exit(1);
}
if (!env.STAGING_URL.includes("lbtecftvfvjjppdvtmgj")) {
  console.error("STAGING_URL is not the staging project. Stopping.");
  process.exit(1);
}
if (!env.MAIN_URL.includes("onvslvjxeeatvanybjsk")) {
  console.error("MAIN_URL is not the main project. Stopping.");
  process.exit(1);
}

const APPLY = process.argv.includes("--apply");
const BUCKET = "efcc-media";
const USER_COLUMNS = ["created_by", "updated_by", "uploaded_by", "author_id"];
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const staging = createClient(env.STAGING_URL, env.STAGING_KEY, opts);
const main = createClient(env.MAIN_URL, env.MAIN_KEY, opts);

async function readAll(client, table) {
  const { data, error } = await client.from(table).select("*").limit(5000);
  if (error) throw new Error(`${table}: ${error.message}`);
  return data ?? [];
}

async function readByIds(client, table, ids) {
  if (!ids.length) return [];
  const { data, error } = await client.from(table).select("*").in("id", ids);
  if (error) throw new Error(`${table}: ${error.message}`);
  return data ?? [];
}

function remap(row) {
  const copy = { ...row };
  for (const column of USER_COLUMNS) {
    if (column in copy && copy[column] !== null) copy[column] = env.MAIN_ADMIN_ID;
  }
  return copy;
}

function plan(source, target) {
  const ids = new Set(target.map(r => r.id));
  const slugs = new Set(target.map(r => r.slug).filter(Boolean));
  const insert = [];
  const existing = [];
  const conflicts = [];
  for (const row of source) {
    if (ids.has(row.id)) existing.push(row);
    else if (row.slug && slugs.has(row.slug)) conflicts.push(row);
    else insert.push(row);
  }
  return { insert, existing, conflicts };
}

const label = r => r.full_name ?? r.name ?? r.id;

const players = plan(await readAll(staging, "players"), await readAll(main, "players"));
const staff = plan(await readAll(staging, "team_staff"), await readAll(main, "team_staff"));

const wantedMediaIds = [
  ...new Set(
    [...players.insert, ...staff.insert].map(r => r.photo_media_id).filter(Boolean)
  )
];
const stagingMedia = await readByIds(staging, "media_items", wantedMediaIds);
const mainMedia = await readByIds(main, "media_items", wantedMediaIds);
const mainMediaIds = new Set(mainMedia.map(m => m.id));
const stagingMediaIds = new Set(stagingMedia.map(m => m.id));
const mediaToInsert = stagingMedia.filter(m => !mainMediaIds.has(m.id));
const orphanPhotoRefs = wantedMediaIds.filter(id => !stagingMediaIds.has(id));

console.log("\n=== PLAN (" + (APPLY ? "APPLY" : "DRY RUN") + ") ===");
console.log(`Players   : ${players.insert.length} to copy, ${players.existing.length} already in main, ${players.conflicts.length} slug conflicts`);
console.log(`Staff     : ${staff.insert.length} to copy, ${staff.existing.length} already in main, ${staff.conflicts.length} slug conflicts`);
console.log(`Photos    : ${mediaToInsert.length} media rows and files to copy, ${mainMedia.length} already in main`);
if (orphanPhotoRefs.length) console.log(`Warning   : ${orphanPhotoRefs.length} photo reference(s) have no media row in staging; those records will be copied without a photo.`);
for (const r of players.conflicts) console.log(`  Skipped (slug in use in main): player ${label(r)} [${r.slug}]`);
for (const r of staff.conflicts) console.log(`  Skipped (slug in use in main): staff ${label(r)} [${r.slug}]`);
for (const r of players.insert) console.log(`  + player ${label(r)}`);
for (const r of staff.insert) console.log(`  + staff  ${label(r)}`);

if (!APPLY) {
  console.log("\nDry run only. Nothing was written. Re-run with --apply to copy.");
  process.exit(0);
}

let failures = 0;

for (const media of mediaToInsert) {
  const path = media.storage_path;
  const { data: blob, error: downloadError } = await staging.storage.from(BUCKET).download(path);
  if (downloadError || !blob) {
    console.error(`FILE FAILED (download) ${path}: ${downloadError?.message}`);
    failures++;
    media._skip = true;
    continue;
  }
  const { error: uploadError } = await main.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: false });
  if (uploadError && !/already exists|duplicate/i.test(uploadError.message)) {
    console.error(`FILE FAILED (upload) ${path}: ${uploadError.message}`);
    failures++;
    media._skip = true;
    continue;
  }
  console.log(`file copied: ${path}`);
}

const copiedMediaIds = new Set(mainMedia.map(m => m.id));
for (const media of mediaToInsert) {
  if (media._skip) continue;
  const { _skip, ...row } = media;
  const { error } = await main.from("media_items").insert(remap(row));
  if (error) {
    console.error(`MEDIA ROW FAILED ${media.id}: ${error.message}`);
    failures++;
  } else {
    copiedMediaIds.add(media.id);
  }
}

async function insertRows(table, rows) {
  for (const row of rows) {
    const copy = remap(row);
    if (copy.photo_media_id && !copiedMediaIds.has(copy.photo_media_id)) {
      console.warn(`  ${label(row)}: photo not available, copying without photo.`);
      copy.photo_media_id = null;
    }
    const { error } = await main.from(table).insert(copy);
    if (error) {
      console.error(`${table.toUpperCase()} FAILED ${label(row)}: ${error.message}`);
      failures++;
    } else {
      console.log(`${table} copied: ${label(row)}`);
    }
  }
}

await insertRows("players", players.insert);
await insertRows("team_staff", staff.insert);

console.log(failures ? `\nFinished with ${failures} failure(s). Send me the lines above.` : "\nFinished with no failures.");
