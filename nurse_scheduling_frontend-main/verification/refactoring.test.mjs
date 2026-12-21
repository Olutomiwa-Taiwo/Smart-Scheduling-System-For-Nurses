/**
 * Dependency-free smoke tests for the refactored frontend's pure JS modules.
 * Run using Node 24+: node --test verification/refactoring.test.mjs
 * The React/Jest component suites still require the project's npm dependencies.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { registerHooks } from "node:module";

// The app uses bundler-style extensionless imports. Resolve those in Node.
registerHooks({
  resolve(specifier, context, nextResolve) {
    const relative = specifier.startsWith("./") || specifier.startsWith("../");
    if (relative && !/\.[a-z]+$/i.test(specifier)) {
      return nextResolve(`${specifier}.js`, context);
    }
    return nextResolve(specifier, context);
  },
});

const { apiDataService: service } = await import("../src/services/apiservices.js");
const { requestJson } = await import("../src/services/httpClient.js");
const auth = await import("../src/utils/auth.js");
const helpers = await import("../src/utils/dashboardUtils.js");

const originalFetch = globalThis.fetch;
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
const storage = new Map();
const calls = [];
let responses = [];

const ok = (data, status = 200) => ({ ok: true, status, json: async () => data });
const bad = (status, text) => ({ ok: false, status, text: async () => text });

beforeEach(() => {
  storage.clear();
  calls.length = 0;
  responses = [];
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: (key) => storage.delete(key),
      clear: () => storage.clear(),
    },
  });
  globalThis.fetch = async (...args) => {
    calls.push(args);
    if (!responses.length) throw new Error("Unexpected network request in test");
    const response = responses.shift();
    if (response instanceof Error) throw response;
    return response;
  };
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalStorage) Object.defineProperty(globalThis, "sessionStorage", originalStorage);
  else delete globalThis.sessionStorage;
});

test("HTTP transport preserves custom headers and attaches token", async () => {
  sessionStorage.setItem("token", "abc");
  responses.push(ok([]));
  await requestJson("/requests", { headers: { "X-Trace-ID": "test" } });
  assert.deepEqual(calls[0][1].headers, {
    "Content-Type": "application/json", "X-Trace-ID": "test", Authorization: "Bearer abc",
  });
});

test("HTTP error retains the status and JSON message", async () => {
  responses.push(bad(400, '{"error":"Invalid duration"}'));
  await assert.rejects(service.getRequests(), { status: 400, detail: "Invalid duration" });
});

test("HTTP empty delete response is accepted", async () => {
  responses.push({ ok: true, status: 204 });
  assert.equal(await service.deleteNurse(4), null);
  assert.equal(calls[0][1].method, "DELETE");
});

test("API does not request a missing resource ID", () => {
  assert.throws(() => service.deleteRequest(null));
  assert.equal(calls.length, 0);
});

test("invalid list payload is not treated as empty", async () => {
  responses.push(ok({ error: "invalid list" }));
  await assert.rejects(service.getShifts(), /Invalid shifts response/);
});

test("real login endpoint creates a valid session", async () => {
  sessionStorage.setItem("token", "stale");
  responses.push(ok({
    token: "new-token", email: "nurse@example.com", firstName: "Jane",
    lastName: "Doe", role: "nurse",
  }));
  assert.equal(await auth.login("nurse", "nurse@example.com", "secret"), true);
  assert.ok(calls[0][0].endsWith("/login"));
  assert.equal(calls[0][1].headers.Authorization, undefined);
  assert.equal(auth.getToken(), "new-token");
  assert.equal(auth.getCurrentUser().name, "Jane Doe");
});

test("role mismatch cannot leave a stale or invalid session", async () => {
  sessionStorage.setItem("token", "stale");
  sessionStorage.setItem("current_user", JSON.stringify({ role: "admin" }));
  responses.push(ok({ token: "wrong-role", email: "a@example.com", role: "admin" }));
  assert.equal(await auth.login("nurse", "a@example.com", "secret"), false);
  assert.equal(auth.getToken(), null);
  assert.equal(auth.getCurrentUser(), null);
});

test("corrupted session data is safely rejected", () => {
  sessionStorage.setItem("token", "stale");
  sessionStorage.setItem("current_user", "{not-json");
  assert.equal(auth.getCurrentUser(), null);
  assert.equal(auth.getToken(), null);
});

test("signup does not store a token", async () => {
  responses.push(ok({ token: "registration-token" }, 201));
  assert.equal(await auth.signup({
    firstName: "Jane", lastName: "Doe", email: "jane@example.com",
    password: "secret", role: "nurse",
  }), true);
  assert.equal(auth.getToken(), null);
});

test("account update replaces token and updates local email", async () => {
  sessionStorage.setItem("token", "old-token");
  sessionStorage.setItem("current_user", JSON.stringify({ email: "old@example.com", role: "nurse" }));
  responses.push(ok({ token: "new-token", message: "Updated" }));
  assert.equal((await auth.updateAccount("existing", "", "new@example.com")).success, true);
  assert.equal(auth.getToken(), "new-token");
  assert.equal(auth.getCurrentUser().email, "new@example.com");
});

const nurses = [
  { ID: 1, name: "Jane Doe", skills: ["ICU"] },
  { id: "2", name: "Bob Doe", skills: "ER, IV" },
];
const shifts = [{ nurse_id: "1", request_id: 10 }, { nurse_id: 2, request_id: "11" }];
const requests = [{ ID: 10, patient_id: 101 }, { id: 11, patient_id: 102 }];

test("indexed nurse assignments join numeric and string IDs", async () => {
  responses.push(ok(nurses), ok(shifts));
  const users = await service.getUsers();
  assert.deepEqual(users.map((user) => user.assignedPatients), [[10], ["11"]]);
  assert.deepEqual(users[1].skills, ["ER", "IV"]);
});

test("patients are deduplicated by normalized ID", async () => {
  responses.push(ok([...requests, { ID: 12, patient_id: "102" }]));
  assert.equal((await service.getUsersByRole("client")).length, 2);
});

test("nurse assignment filter supports lowercase request IDs", async () => {
  responses.push(ok(shifts), ok(nurses), ok(requests));
  const clients = await service.getClientsForNurse({ id: 2 });
  assert.deepEqual(clients.map((client) => client.id), [11]);
});

test("explicit IDs take priority over conflicting names", async () => {
  responses.push(ok(shifts), ok(nurses), ok(requests));
  const clients = await service.getClientsForNurse({ id: 1, name: "Bob Doe" });
  assert.deepEqual(clients.map((client) => client.id), [10]);
});

test("ambiguous nurse name does not expose another nurse's assignments", async () => {
  responses.push(ok(shifts), ok([nurses[0], { ...nurses[1], name: "Jane Doe" }]), ok(requests));
  await assert.rejects(service.getClientsForNurse({ name: "Jane Doe" }), /could not be uniquely identified/);
});

test("unmatched nurse identity does not silently use the first record", async () => {
  responses.push(ok(shifts), ok(nurses), ok(requests));
  await assert.rejects(service.getClientsForNurse({ name: "Unknown" }), /could not be uniquely identified/);
});

test("network failure differs from a valid empty assignment list", async () => {
  responses.push(new Error("network failure"), ok(nurses), ok(requests));
  await assert.rejects(service.getClientsForNurse({ id: 1 }), /network failure/);
});

test("valid request form produces numbers, unique skills and ISO date", () => {
  const form = {
    patient_id: "3", patient_first_name: "Jane", patient_last_name: "Doe",
    required_skills: "ER, ICU, ER", duration: "4", shift_date: "2027-01-01T09:00",
  };
  const payload = helpers.buildRequestPayload(form);
  assert.equal(payload.patient_id, 3);
  assert.equal(payload.duration, 4);
  assert.deepEqual(payload.required_skills, ["ER", "ICU"]);
  assert.equal(payload.shift_date, new Date(form.shift_date).toISOString());
  for (const fields of [{ duration: "0" }, { patient_id: "1.2" }, { shift_date: "invalid" }]) {
    assert.throws(() => helpers.buildRequestPayload({ ...form, ...fields }));
  }
});

test("editing an existing timestamp preserves the local clock time", () => {
  const date = new Date(2027, 0, 1, 9, 30);
  assert.equal(helpers.toLocalDateInput(date.toISOString()), "2027-01-01T09:30");
});

test("sorting and grouping are pure and missing IDs are never indexed", () => {
  const rows = [
    { ID: 1, date: "bad", status: "COMPLETED" },
    { id: 2, date: "2027-01-01", status: "canceled" },
    { date: "2027-01-02", status: "pending" },
  ];
  assert.deepEqual(helpers.sortByDate(rows, "date", true), [rows[1], rows[2], rows[0]]);
  assert.equal(rows[0].date, "bad");
  assert.deepEqual(helpers.groupRequests(rows), {
    completedRequests: [rows[0]], cancelledRequests: [rows[1]], activeRequests: [rows[2]],
  });
  assert.equal(helpers.indexById(rows).size, 2);
});
