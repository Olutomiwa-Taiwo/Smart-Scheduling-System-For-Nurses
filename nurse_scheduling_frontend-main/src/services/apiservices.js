import { requestJson } from "./httpClient";
import { getCurrentUser, login, logout } from "../utils/auth";

/**
 * API data service for scheduling records.
 * Normalizes inconsistent backend IDs, joins nurses to requests, and keeps HTTP
 * transport and session management in their respective modules.
 */

/** @returns {string|null} Canonical identifier for comparisons and map keys. */
export function normalizeId(value) {
  if (value == null || value === "") return null;
  return String(value);
}

const recordId = (record) => normalizeId(record?.ID ?? record?.id);
const normalizeText = (value) => String(value ?? "").trim().toLowerCase();

/**
 * Validates that an endpoint returned a collection, so malformed data is not
 * silently confused with an empty list.
 */
function requireArray(value, label) {
  if (!Array.isArray(value)) throw new TypeError(`Invalid ${label} response`);
  return value;
}

/** @returns {Array<string>} Skills interpreted from an array or comma-separated string. */
function parseSkills(skills) {
  const values = Array.isArray(skills) ? skills : String(skills ?? "").split(",");
  return values.map((skill) => String(skill).trim()).filter(Boolean);
}

/**
 * Maps a backend nurse to the shape the UI consumes, preserving the editable skills.
 * @param {Object} nurse
 * @returns {Object} Normalized nurse with canonical ID and display fields.
 */
function nurseToUser(nurse) {
  const skills = parseSkills(nurse.skills);
  return {
    id: recordId(nurse),
    name: nurse.name,
    role: "nurse",
    skills,
    specialty: skills.join(", "),
    available: nurse.available ?? true,
    assignedPatients: nurse.assignedPatients ?? [],
    _raw: nurse,
  };
}

/**
 * Maps a patient request to a dashboard row.
 * @param {Object} request
 * @returns {Object} Client display data retaining the original request for schedule details.
 */
function requestToClient(request) {
  return {
    id: request.ID ?? request.id,
    p_id: request.patient_id,
    name:
      `${request.patient_first_name ?? ""} ${request.patient_last_name ?? ""}`.trim() ||
      `Patient ${request.patient_id}`,
    status: request.status,
    role: "client",
    condition: parseSkills(request.required_skills).join(", "),
    _raw: request,
  };
}

/**
 * Builds an index once rather than scanning every shift for every nurse.
 * O(n + s) for n nurses and s shifts, instead of O(n * s).
 * @returns {Map<string, Array<string|number>>} Request IDs grouped by nurse ID.
 */
function indexAssignments(shifts) {
  const assignments = new Map();
  for (const shift of shifts) {
    const nurseId = normalizeId(shift.nurse_id);
    if (nurseId === null || normalizeId(shift.request_id) === null) continue;
    if (!assignments.has(nurseId)) assignments.set(nurseId, []);
    assignments.get(nurseId).push(shift.request_id);
  }
  return assignments;
}

/**
 * Resolves identity in priority order and refuses ambiguous matches.
 * The current backend does not expose a nurse ID in its login response, so
 * a unique exact name remains a legacy display fallback, not authorization.
 * @returns {Object|null} A uniquely matched nurse or null.
 */
function findNurse(nurses, identity) {
  if (!identity) return null;
  const unique = (matches) => matches.length === 1 ? matches[0] : null;

  const id = normalizeId(identity.id);
  if (id !== null) return unique(nurses.filter((nurse) => recordId(nurse) === id));

  const authUserId = normalizeId(identity.authUserId);
  if (authUserId !== null) {
    return unique(nurses.filter((nurse) => normalizeId(nurse.auth_user_id) === authUserId));
  }

  const email = normalizeText(identity.email);
  if (email) {
    const matches = nurses.filter((nurse) => normalizeText(nurse.email) === email);
    if (matches.length) return unique(matches);
  }

  const name = normalizeText(
    identity.name || [identity.firstName, identity.lastName].filter(Boolean).join(" "),
  );
  if (!name) return null;

  // Do not match by name when a record exposes a different explicit email.
  return unique(nurses.filter((nurse) =>
    (!email || !normalizeText(nurse.email)) && normalizeText(nurse.name) === name,
  ));
}

/** Encodes an existing record's identifier for a resource URL. */
function resourcePath(resource, id) {
  const normalized = normalizeId(id);
  if (normalized === null) throw new TypeError("Record identifier is required");
  return `/${resource}/${encodeURIComponent(normalized)}`;
}

function writeRecord(path, method, body) {
  return requestJson(path, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

class ApiDataService {
  /**
   * Compatibility entry point; all authentication now uses the shared auth module.
   * @returns {Promise<Object|null>} Signed-in profile or null on failure.
   */
  async login(email, password, role = "nurse") {
    return (await login(role, email, password)) ? getCurrentUser() : null;
  }

  /** Compatibility helper for existing callers that provide a token. */
  setToken(token) {
    sessionStorage.setItem("token", token);
  }

  logout() {
    logout();
  }

  /** @returns {Object|null} Current browser session profile. */
  getCurrentUser() {
    return getCurrentUser();
  }

  /** @returns {Promise<Array<Object>>} Nurses and their assigned request identifiers. */
  async getUsers() {
    const [rawNurses, rawShifts] = await Promise.all([
      requestJson("/nurses"),
      requestJson("/shifts"),
    ]);
    const nurses = requireArray(rawNurses, "nurses");
    const shifts = requireArray(rawShifts, "shifts");
    const assignments = indexAssignments(shifts);

    return nurses.map((nurse) => ({
      ...nurseToUser(nurse),
      assignedPatients: assignments.get(recordId(nurse)) ?? [],
    }));
  }

  /**
   * Retrieves nurses or distinct patients, depending on the requested role.
   * @returns {Promise<Array<Object>>} Users matching the role.
   */
  async getUsersByRole(role) {
    if (role === "nurse") return this.getUsers();
    if (role !== "client") return [];

    const requests = await this.getRequests();
    const seen = new Set();
    return requests.filter((request) => {
      // Normalize before deduplication: numeric and string forms of an ID agree.
      const patientId = normalizeId(request.patient_id);
      if (patientId === null || seen.has(patientId)) return false;
      seen.add(patientId);
      return true;
    }).map(requestToClient);
  }

  /**
   * Joins a nurse's assigned shifts to their patient requests.
   * @param {Object} identity - Nurse ID, auth ID, email or legacy full name.
   * @returns {Promise<Array<Object>>} Assigned requests, or an empty array if none.
   * @throws {Error} If the identity cannot be resolved uniquely or loading fails.
   */
  async getClientsForNurse(identity) {
    if (!identity) throw new Error("Nurse identity is required");
    const [rawShifts, rawNurses, requests] = await Promise.all([
      this.getShifts(),
      requestJson("/nurses"),
      this.getRequests(),
    ]);
    const nurse = findNurse(requireArray(rawNurses, "nurses"), identity);
    const id = recordId(nurse);
    if (id === null) throw new Error("Nurse profile could not be uniquely identified");

    const assignedIds = new Set(
      (indexAssignments(rawShifts).get(id) ?? []).map(normalizeId),
    );
    return requests
      .filter((request) => assignedIds.has(recordId(request)))
      .map(requestToClient);
  }

  /** Creates a nurse and lets the backend provision its account transactionally. */
  createNurse(nurse) {
    return writeRecord("/nurses", "POST", nurse);
  }

  /** Updates an existing nurse record. */
  updateNurse(id, nurse) {
    return writeRecord(resourcePath("nurses", id), "PUT", nurse);
  }

  /** Deletes an existing nurse record. */
  deleteNurse(id) {
    return writeRecord(resourcePath("nurses", id), "DELETE");
  }

  /** Creates a patient request. */
  createRequest(request) {
    return writeRecord("/requests", "POST", request);
  }

  /** Updates a patient request. */
  updateRequest(id, request) {
    return writeRecord(resourcePath("requests", id), "PUT", request);
  }

  /** Deletes a patient request. */
  deleteRequest(id) {
    return writeRecord(resourcePath("requests", id), "DELETE");
  }

  /** @returns {Promise<Array<Object>>} Scheduled shift records. */
  async getShifts() {
    return requireArray(await requestJson("/shifts"), "shifts");
  }

  /** @returns {Promise<Array<Object>>} Patient request records. */
  async getRequests() {
    return requireArray(await requestJson("/requests"), "requests");
  }
}

export const apiDataService = new ApiDataService();
// Keep the established export name for existing pages and automated tests.
export const mockDataService = apiDataService;
