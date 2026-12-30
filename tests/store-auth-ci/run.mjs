import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const baseUrl = process.env.CI_SUPABASE_URL;
const anonKey = process.env.CI_SUPABASE_ANON_KEY;
const serviceRoleKey = process.env.CI_SUPABASE_SERVICE_ROLE_KEY;
assert(baseUrl && anonKey && serviceRoleKey, "Local Supabase environment is incomplete");

const productIds = [
  "10000000-0000-4000-8000-000000000001",
  "10000000-0000-4000-8000-000000000002",
  "10000000-0000-4000-8000-000000000003",
];
const expectedVariantId = "20000000-0000-4000-8000-000000000001";

async function request(path, { token = anonKey, key = anonKey, ...options } = {}) {
  return fetch(new URL(path, baseUrl), {
    ...options,
    headers: {
      apikey: key,
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
}

async function createUser(role) {
  const suffix = randomBytes(12).toString("hex");
  const email = `store-auth-${process.env.GITHUB_RUN_ID}-${role}-${suffix}@example.invalid`;
  const password = `Ci-${randomBytes(24).toString("base64url")}aA1!`;
  const created = await request("/auth/v1/admin/users", {
    method: "POST",
    token: serviceRoleKey,
    key: serviceRoleKey,
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  assert.equal(created.status, 200, `Auth user provisioning failed for ${role}`);
  const user = await created.json();
  assert(user.id, `Auth did not return an ID for ${role}`);

  if (role !== "customer") {
    const roleResponse = await request("/rest/v1/user_roles", {
      method: "POST",
      token: serviceRoleKey,
      key: serviceRoleKey,
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ user_id: user.id, role }),
    });
    assert.equal(roleResponse.status, 201, `Role provisioning failed for ${role}`);
  }

  const signedIn = await request("/auth/v1/token?grant_type=password", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  assert.equal(signedIn.status, 200, `Password sign-in failed for ${role}`);
  const session = await signedIn.json();
  assert(session.access_token, `GoTrue did not issue an access token for ${role}`);
  const claims = JSON.parse(Buffer.from(session.access_token.split(".")[1], "base64url").toString("utf8"));
  assert.equal(claims.sub, user.id, `GoTrue token subject mismatch for ${role}`);
  assert.equal(claims.role, "authenticated", `GoTrue token role mismatch for ${role}`);
  return session.access_token;
}

function restHeaders(token) {
  return { token, key: anonKey };
}

async function callRpc(name, token) {
  return request(`/rest/v1/rpc/${name}`, {
    ...restHeaders(token),
    method: "POST",
    body: JSON.stringify({ p_product_ids: productIds }),
  });
}

const users = {};
for (const role of ["super_admin", "admin", "shop_manager", "editor", "customer"]) {
  users[role] = await createUser(role);
}

const publicResponse = await callRpc("store_public_product_variants", anonKey);
assert.equal(publicResponse.status, 200, "anon can execute the public variant RPC");
const publicRows = await publicResponse.json();
assert.equal(publicRows.length, 1, "public catalog filters inactive and unpublished products and variants");
assert.equal(publicRows[0].id, expectedVariantId, "public catalog returns only the published active variant");
assert.equal(publicRows[0].available, true, "availability is computed from stock minus reservations");
assert.deepEqual(
  Object.keys(publicRows[0]).sort(),
  ["available", "colour", "display_order", "id", "price_kobo", "product_id", "size"],
  "public catalog has exactly the migration 0041 safe response shape",
);
for (const row of publicRows) {
  assert(!("stock_quantity" in row), "public catalog omits stock_quantity");
  assert(!("reserved_quantity" in row), "public catalog omits reserved_quantity");
}
console.log("PASS public RPC filters hidden catalog rows and returns safe availability only");

const customerPublicResponse = await callRpc("store_public_product_variants", users.customer);
assert.equal(customerPublicResponse.status, 200, "customer can execute the public variant RPC");
assert.deepEqual(await customerPublicResponse.json(), publicRows, "customer receives the same safe public catalog");
console.log("PASS ordinary authenticated customer receives the same safe catalog");

const principals = ["anon", "customer", "super_admin", "admin", "shop_manager", "editor"];
const tokens = { anon: anonKey, ...users };
for (const principal of principals) {
  for (const field of ["stock_quantity", "reserved_quantity"]) {
    const direct = await request(
      `/rest/v1/product_variants?select=${field}`,
      restHeaders(tokens[principal]),
    );
    assert.notEqual(direct.status, 200, `${principal} cannot read ${field} directly`);
    const denial = await direct.json();
    assert.equal(
      denial.code,
      "42501",
      `${principal} direct ${field} request must fail with PostgreSQL authorization code 42501`,
    );
  }
}
console.log("PASS anon, customer, and all tested staff roles are denied direct inventory columns");

const anonStaff = await callRpc("store_admin_product_variants", anonKey);
assert(!anonStaff.ok, "anon cannot execute the staff inventory RPC");
const customerStaff = await callRpc("store_admin_product_variants", users.customer);
assert(!customerStaff.ok, "ordinary customer is rejected by staff authorization");
const customerError = await customerStaff.json();
assert.equal(customerError.code, "42501", "customer request reached and failed the staff authorization check");
const editorStaff = await callRpc("store_admin_product_variants", users.editor);
assert(!editorStaff.ok, "editor is rejected by Store staff authorization");
const editorError = await editorStaff.json();
assert.equal(editorError.code, "42501", "editor request reached and failed the Store role authorization check");
console.log("PASS anon, customer, and editor are denied the staff inventory RPC");

for (const role of ["super_admin", "admin", "shop_manager"]) {
  const response = await callRpc("store_admin_product_variants", users[role]);
  assert.equal(response.status, 200, `${role} can execute the staff inventory RPC`);
  const rows = await response.json();
  assert.equal(rows.length, 4, `${role} can see all synthetic variants for the requested products`);
  assert(rows.every(row => "stock_quantity" in row && "reserved_quantity" in row), `${role} receives staff inventory fields`);
}
console.log("PASS super_admin, admin, and shop_manager can use the staff inventory RPC");
