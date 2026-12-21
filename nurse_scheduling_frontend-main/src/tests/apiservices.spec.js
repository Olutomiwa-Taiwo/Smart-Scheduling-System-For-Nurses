import { mockDataService as service, normalizeId } from "../services/apiservices";
import { requestJson } from "../services/httpClient";

/** Repeatable fake responses, with no real network requests. */
const ok = (body, status = 200) => ({
  ok: true, status, json: async () => body,
});
const fail = (status, detail) => ({
  ok: false, status, text: async () => detail,
});

const nurses = [
  { ID: 1, name: "Alice Doe", skills: ["ICU"], available: true },
  { id: "2", name: "Bob Doe", skills: "ER, IV" },
];
const shifts = [
  { nurse_id: "1", request_id: 10 },
  { nurse_id: 2, request_id: "11" },
  { nurse_id: 2, request_id: 12 },
];
const requests = [
  { ID: 10, patient_id: 101, patient_first_name: "Patient", patient_last_name: "One", required_skills: ["ICU"] },
  { id: 11, patient_id: "102", required_skills: "ER" },
  { ID: 12, patient_id: 102 },
];

describe("API service", () => {
  let originalFetch;
  beforeEach(() => {
    originalFetch = global.fetch;
    global.fetch = jest.fn();
    sessionStorage.clear();
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    global.fetch = originalFetch;
    sessionStorage.clear();
    jest.restoreAllMocks();
  });

  describe("transport and CRUD", () => {
    test("attaches the session token while preserving custom headers", async () => {
      sessionStorage.setItem("token", "session-token");
      global.fetch.mockResolvedValue(ok([]));
      await requestJson("/requests", { headers: { "X-Trace-ID": "test" } });
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/requests"),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: "Bearer session-token",
            "X-Trace-ID": "test",
          }),
        }),
      );
    });

    test("reads all three scheduling collections", async () => {
      global.fetch.mockResolvedValue(ok([]));
      await expect(service.getRequests()).resolves.toEqual([]);
      await expect(service.getShifts()).resolves.toEqual([]);
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    test.each([
      ["createRequest", [{ a: 1 }], "/requests", "POST", { a: 1 }],
      ["updateRequest", [12, { b: 2 }], "/requests/12", "PUT", { b: 2 }],
      ["deleteRequest", [12], "/requests/12", "DELETE", undefined],
      ["createNurse", [{ name: "A" }], "/nurses", "POST", { name: "A" }],
      ["updateNurse", [3, { name: "B" }], "/nurses/3", "PUT", { name: "B" }],
      ["deleteNurse", [3], "/nurses/3", "DELETE", undefined],
    ])("%s sends the expected endpoint, method and payload", async (method, args, path, verb, body) => {
      global.fetch.mockResolvedValue(ok({}));
      await service[method](...args);
      const [url, options] = global.fetch.mock.calls[0];
      expect(url.endsWith(path)).toBe(true);
      expect(options.method).toBe(verb);
      expect(options.body).toBe(body === undefined ? undefined : JSON.stringify(body));
    });

    test("handles HTTP 204 without trying to parse JSON", async () => {
      global.fetch.mockResolvedValue(ok(null, 204));
      await expect(service.deleteRequest(9)).resolves.toBeNull();
    });

    test("exposes the status and server error text", async () => {
      global.fetch.mockResolvedValue(fail(403, "Forbidden"));
      await expect(service.getRequests()).rejects.toThrow("API Error [403] /requests: Forbidden");
    });

    test("handles a JSON error payload", async () => {
      global.fetch.mockResolvedValue(fail(400, '{"error":"Invalid duration"}'));
      await expect(service.getRequests()).rejects.toMatchObject({ status: 400, detail: "Invalid duration" });
    });

    test("rejects malformed collection responses", async () => {
      global.fetch.mockResolvedValue(ok({ unexpected: true }));
      await expect(service.getRequests()).rejects.toThrow("Invalid requests response");
    });

    test("rejects a missing ID before making a network request", () => {
      expect(() => service.deleteNurse(undefined)).toThrow("Record identifier is required");
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  describe("data normalization and assignment filtering", () => {
    test("normalizes numeric and string IDs consistently", () => {
      expect(normalizeId(12)).toBe(normalizeId("12"));
      expect(normalizeId(undefined)).toBeNull();
    });

    test("joins mixed-case IDs and retains editable nurse skills", async () => {
      global.fetch.mockResolvedValueOnce(ok(nurses)).mockResolvedValueOnce(ok(shifts));
      const users = await service.getUsers();
      expect(users[0]).toMatchObject({ id: "1", skills: ["ICU"], assignedPatients: [10] });
      expect(users[1]).toMatchObject({ id: "2", specialty: "ER, IV", assignedPatients: ["11", 12] });
    });

    test("deduplicates patients with equivalent numeric and string IDs", async () => {
      global.fetch.mockResolvedValue(ok([...requests, { ID: 13, patient_id: null }]));
      const clients = await service.getUsersByRole("client");
      expect(clients).toHaveLength(2);
      expect(clients[1]).toMatchObject({ id: 11, name: "Patient 102" });
    });

    test("unsupported roles return an empty list", async () => {
      await expect(service.getUsersByRole("other")).resolves.toEqual([]);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    const mockAssignments = (records = nurses) => {
      global.fetch
        .mockResolvedValueOnce(ok(shifts))
        .mockResolvedValueOnce(ok(records))
        .mockResolvedValueOnce(ok(requests));
    };

    test("returns only requests assigned to the identified nurse", async () => {
      mockAssignments();
      const result = await service.getClientsForNurse({ id: "2" });
      expect(result.map((client) => client.id)).toEqual([11, 12]);
    });

    test("an explicit nurse ID takes priority over a conflicting name", async () => {
      mockAssignments();
      const result = await service.getClientsForNurse({ id: 1, name: "Bob Doe" });
      expect(result.map((client) => client.id)).toEqual([10]);
    });

    test("resolves a unique legacy name", async () => {
      mockAssignments();
      const result = await service.getClientsForNurse({ firstName: "Alice", lastName: "Doe" });
      expect(result).toHaveLength(1);
    });

    test("resolves by explicitly provided auth user ID", async () => {
      mockAssignments([{ ...nurses[0], auth_user_id: 77 }, nurses[1]]);
      const result = await service.getClientsForNurse({ authUserId: "77" });
      expect(result.map((client) => client.id)).toEqual([10]);
    });

    test("resolves by exact email when present", async () => {
      mockAssignments([{ ...nurses[0], email: "alice@example.com" }, nurses[1]]);
      await expect(service.getClientsForNurse({ email: "ALICE@example.com" })).resolves.toHaveLength(1);
    });

    test("does not substitute another nurse when no identity matches", async () => {
      mockAssignments();
      await expect(service.getClientsForNurse({ name: "Unknown" })).rejects.toThrow("could not be uniquely identified");
    });

    test("rejects ambiguous duplicate names", async () => {
      mockAssignments([nurses[0], { ...nurses[1], name: "Alice Doe" }]);
      await expect(service.getClientsForNurse({ name: "Alice Doe" })).rejects.toThrow("could not be uniquely identified");
    });

    test("distinguishes a failed lookup from a valid empty assignment list", async () => {
      global.fetch.mockRejectedValue(new Error("network unavailable"));
      await expect(service.getClientsForNurse({ id: 1 })).rejects.toThrow("network unavailable");
    });

    test("a missing identity cannot initiate requests", async () => {
      await expect(service.getClientsForNurse(undefined)).rejects.toThrow("identity is required");
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  describe("session compatibility", () => {
    test("uses the real login endpoint and flat response contract", async () => {
      global.fetch.mockResolvedValue(ok({
        token: "token", role: "nurse", email: "alice@example.com",
        firstName: "Alice", lastName: "Doe",
      }));
      const user = await service.login("alice@example.com", "password");
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/login"),
        expect.objectContaining({ body: JSON.stringify({ role: "nurse", email: "alice@example.com", password: "password" }) }),
      );
      expect(user).toMatchObject({ name: "Alice Doe", role: "nurse" });
      expect(service.getCurrentUser()).toEqual(user);
      service.logout();
      expect(service.getCurrentUser()).toBeNull();
    });

    test("rejects a missing token and does not leave a session", async () => {
      global.fetch.mockResolvedValue(ok({ role: "nurse" }));
      await expect(service.login("alice@example.com", "password")).resolves.toBeNull();
      expect(sessionStorage.getItem("token")).toBeNull();
    });
  });
});
