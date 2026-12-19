/**
 * API data service for the nurse scheduling application.
 *
 * Responsibilities:
 * - Send authenticated HTTP requests to the backend.
 * - Normalize backend records for frontend consumption.
 * - Manage the current user's session information.
 * - Expose focused methods for nurse, request, and shift operations.
 *
 * The API base URL can be overridden with REACT_APP_API_BASE_URL.
 */

const BASE_URL =
  process.env.REACT_APP_API_BASE_URL?.trim() || "/api";

/**
 * Sends an HTTP request to the application API.
 *
 * The stored session token is attached as a Bearer token when available.
 * Non-success responses are converted into descriptive JavaScript errors.
 *
 * @param {string} path - API endpoint path, such as "/nurses".
 * @param {Object} options - Fetch options such as method and body.
 * @returns {Promise<any>} Parsed JSON response, or null for HTTP 204.
 * @throws {Error} When the server returns a non-success status.
 */
async function apiFetch(path, options = {}) {
  const token = sessionStorage.getItem("token");

  const response = await fetch(`${BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
    ...options,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`API Error [${response.status}] ${path}: ${errorText}`);
  }

  // DELETE endpoints may return 204 No Content instead of a JSON body.
  if (response.status === 204) {
    return null;
  }

  return response.json();
}

/**
 * Converts a backend nurse record into the user shape expected by the UI.
 *
 * Supports both uppercase database IDs (ID) and lowercase IDs (id), since
 * API responses may use either representation.
 *
 * @param {Object} nurse - Nurse record returned by the backend.
 * @returns {Object} Normalized nurse user object.
 */
function nurseToUser(nurse) {
  return {
    id: String(nurse.ID ?? nurse.id),
    name: nurse.name,
    role: "nurse",
    specialty: Array.isArray(nurse.skills) ? nurse.skills.join(", ") : "",
    available: nurse.available ?? true,
    assignedPatients: nurse.assignedPatients,
    _raw: nurse,
  };
}

/**
 * Converts a backend patient request into the client shape used by the UI.
 *
 * @param {Object} request - Patient request returned by the backend.
 * @returns {Object} Normalized client object.
 */
function requestToClient(request) {
  return {
    id: request.ID,
    p_id: request.patient_id,
    name:
      `${request.patient_first_name ?? ""} ${request.patient_last_name ?? ""}`.trim() ||
      `Patient ${request.patient_id}`,
    status: request.status,
    role: "client",
    condition: Array.isArray(request.required_skills)
      ? request.required_skills.join(", ")
      : (request.required_skills ?? ""),
    _raw: request,
  };
}

/**
 * Provides the frontend with a single interface for backend data operations.
 *
 * Methods intentionally return the shapes expected by the existing pages.
 * Login and nurse-client lookup preserve the application's existing
 * fallback behavior when optional profile lookups fail.
 */
class ApiDataService {
  /**
   * Authenticates a user and stores the returned session information.
   *
   * The backend token payload is decoded to obtain the user's role and email.
   * For nurses, the service also attempts to resolve the matching nurse
   * profile so the UI can use the nurse's application record.
   *
   * @param {string} email - User's login email.
   * @param {string} password - User's password.
   * @returns {Promise<Object|null>} User profile, or null if login fails.
   */
  async login(email, password) {
    try {
      const data = await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });

      const token = data.token ?? data.access_token ?? data.jwt;
      if (!token) {
        throw new Error("No token in login response");
      }

      sessionStorage.setItem("token", token);

      const payloadB64 = token.split(".")[1];
      const payload = JSON.parse(
        atob(payloadB64.replace(/-/g, "+").replace(/_/g, "/")),
      );

      const role = payload.role ?? "nurse";
      const userEmail = payload.email ?? email;

      let user = {
        id: undefined,
        name: userEmail,
        email: userEmail,
        role,
      };

      if (role === "nurse") {
        try {
          const nurses = await apiFetch("/nurses");
          const matched =
            nurses.find(
              (nurse) =>
                nurse.email === userEmail ||
                nurse.name?.toLowerCase() ===
                  userEmail.split("@")[0].toLowerCase(),
            ) ?? nurses[0];

          if (matched) {
            const nurseUser = nurseToUser(matched);
            user = { ...nurseUser, email: userEmail, role };
          }
        } catch (err) {
          // A successful login remains usable if the optional nurse-profile
          // lookup fails; retain the identity information from the token.
          console.warn("Could not resolve nurse record after login:", err);
          user.id = String(payload.sub ?? payload.id ?? "nurse-unknown");
        }
      }

      sessionStorage.setItem("current_user", JSON.stringify(user));
      return user;
    } catch (err) {
      console.error("Login failed:", err);
      return null;
    }
  }

  /**
   * Stores an authentication token in the current browser session.
   *
   * @param {string} token - Token returned by the authentication endpoint.
   */
  setToken(token) {
    sessionStorage.setItem("token", token);
  }

  /**
   * Clears the stored user profile and authentication token.
   */
  logout() {
    sessionStorage.removeItem("current_user");
    sessionStorage.removeItem("token");
  }

  /**
   * Returns the user profile stored for the current browser session.
   *
   * @returns {Object|null} Parsed user profile, or null when none is stored.
   */
  getCurrentUser() {
    return JSON.parse(sessionStorage.getItem("current_user"));
  }

  /**
   * Retrieves nurses and their assigned patient request IDs.
   *
   * @returns {Promise<Array<Object>>} Normalized nurse records.
   */
  async getUsers() {
    const [nurses, scheduledRequests] = await Promise.all([
      apiFetch("/nurses"),
      apiFetch("/shifts"),
    ]);

    return nurses.map((nurse) => {
      const assignedPatients = scheduledRequests
        .filter((shift) => shift.nurse_id === nurse.ID)
        .map((shift) => shift.request_id);

      return {
        ...nurseToUser(nurse),
        assignedPatients,
      };
    });
  }

  /**
   * Retrieves users for a supported application role.
   *
   * Nurse users are built from nurse and shift records. Client users are
   * derived from patient requests and deduplicated by patient ID.
   *
   * @param {string} role - Requested role ("nurse" or "client").
   * @returns {Promise<Array<Object>>} Users matching the requested role.
   */
  async getUsersByRole(role) {
    if (role === "nurse") {
      return this.getUsers();
    }

    if (role === "client") {
      const requests = await apiFetch("/requests");
      const seen = new Set();

      return requests
        .filter((request) => {
          if (!request.patient_id || seen.has(request.patient_id)) {
            return false;
          }

          seen.add(request.patient_id);
          return true;
        })
        .map(requestToClient);
    }

    return [];
  }

  /**
   * Retrieves the patient requests assigned to a specific nurse.
   *
   * Nurse identity can be resolved by ID, name, or email. The three backend
   * collections are fetched concurrently to reduce total waiting time.
   *
   * @param {Object} nurseIdentity - Available nurse identity fields.
   * @returns {Promise<Array<Object>>} Assigned patient records.
   */
  async getClientsForNurse(nurseIdentity) {
    try {
      const [scheduledShifts, nurses, requests] = await Promise.all([
        apiFetch("/shifts"),
        apiFetch("/nurses"),
        apiFetch("/requests"),
      ]);

      const fullName =
        nurseIdentity?.name ||
        [nurseIdentity?.firstName, nurseIdentity?.lastName]
          .filter(Boolean)
          .join(" ")
          .trim();

      const nurseRecord = nurses.find((nurse) => {
        const nurseId = String(nurse.ID ?? nurse.id);
        const inputId = String(nurseIdentity?.id ?? "");

        const byId = inputId && nurseId === inputId;
        const byName =
          fullName &&
          String(nurse.name || "").toLowerCase() === fullName.toLowerCase();
        const byEmail =
          nurseIdentity?.email &&
          String(nurse.email || "").toLowerCase() ===
            String(nurseIdentity.email).toLowerCase();

        return byId || byName || byEmail;
      });

      if (!nurseRecord) {
        console.warn(
          "getClientsForNurse: nurse record not found",
          nurseIdentity,
        );
        return [];
      }

      const nurseId = String(nurseRecord.ID ?? nurseRecord.id);
      const assignedRequestIds = new Set(
        scheduledShifts
          .filter((shift) => String(shift.nurse_id) === nurseId)
          .map((shift) => String(shift.request_id)),
      );

      return requests
        .filter((request) =>
          assignedRequestIds.has(String(request.ID ?? request.id)),
        )
        .map(requestToClient);
    } catch (err) {
      console.error("getClientsForNurse error:", err);
      return [];
    }
  }

  /** Creates a nurse record. */
  async createNurse(nurse) {
    return apiFetch("/nurses", {
      method: "POST",
      body: JSON.stringify(nurse),
    });
  }

  /** Updates an existing nurse record by ID. */
  async updateNurse(id, nurse) {
    return apiFetch(`/nurses/${id}`, {
      method: "PUT",
      body: JSON.stringify(nurse),
    });
  }

  /** Deletes a nurse record by ID. */
  async deleteNurse(id) {
    return apiFetch(`/nurses/${id}`, {
      method: "DELETE",
    });
  }

  /** Creates a patient request. */
  async createRequest(request) {
    return apiFetch("/requests", {
      method: "POST",
      body: JSON.stringify(request),
    });
  }

  /** Updates a patient request by ID. */
  async updateRequest(id, request) {
    return apiFetch(`/requests/${id}`, {
      method: "PUT",
      body: JSON.stringify(request),
    });
  }

  /** Deletes a patient request by ID. */
  async deleteRequest(id) {
    return apiFetch(`/requests/${id}`, {
      method: "DELETE",
    });
  }

  /** Retrieves all scheduled shifts. */
  async getShifts() {
    return apiFetch("/shifts");
  }

  /** Retrieves all patient requests. */
  async getRequests() {
    return apiFetch("/requests");
  }
}

// Export one shared service instance for the application.
export const mockDataService = new ApiDataService();
