import { ApiError, requestJson } from "../services/httpClient";

/** Authentication and browser-session helpers for the MedCare application. */
const SESSION_KEYS = { token: "token", user: "current_user" };
const SUPPORTED_ROLES = new Set(["admin", "nurse"]);

// Existing backend onboarding convention. A production replacement would
// require a server-issued, one-time credential instead of a shared password.
export const DEFAULT_NURSE_PASSWORD = "nursepass";

/**
 * Returns the stored user profile; a malformed or missing profile is not usable.
 * @returns {Object|null}
 */
export function getCurrentUser() {
  const stored = sessionStorage.getItem(SESSION_KEYS.user);
  if (!stored) return null;

  try {
    const user = JSON.parse(stored);
    return user && typeof user === "object" && !Array.isArray(user) ? user : null;
  } catch {
    logout();
    return null;
  }
}

/** @returns {string|null} The currently stored user's role. */
export const getRole = () => getToken() ? getCurrentUser()?.role ?? null : null;

/** @returns {string|null} The access token for this browser session. */
export const getToken = () => sessionStorage.getItem(SESSION_KEYS.token);

/** Removes the local session. Server-side authorization remains authoritative. */
export function logout() {
  sessionStorage.removeItem(SESSION_KEYS.token);
  sessionStorage.removeItem(SESSION_KEYS.user);
}

function storeUser(user) {
  sessionStorage.setItem(SESSION_KEYS.user, JSON.stringify(user));
}

/**
 * Uses the backend's actual /login endpoint and flat response contract.
 * The session is saved only after the returned token and role are validated.
 * @param {string} role
 * @param {string} email
 * @param {string} password
 * @returns {Promise<boolean>} True if authentication succeeds.
 */
export async function login(role, email, password) {
  logout();
  if (!SUPPORTED_ROLES.has(role) || !email?.trim() || !password) return false;

  try {
    const data = await requestJson("/login", {
      method: "POST",
      authenticated: false,
      body: JSON.stringify({ role, email: email.trim(), password }),
    });

    if (
      typeof data?.token !== "string" ||
      !data.token.trim() ||
      data.role !== role ||
      typeof data.email !== "string" ||
      !data.email.trim()
    ) {
      return false;
    }

    const name = [data.firstName, data.lastName].filter(Boolean).join(" ").trim();
    const user = {
      email: data.email,
      firstName: data.firstName,
      lastName: data.lastName,
      role: data.role,
      name: name || data.email,
      mustChangePassword: role === "nurse" && password === DEFAULT_NURSE_PASSWORD,
    };

    // Preserve any explicit identity IDs supplied by a future compatible API.
    if (data.nurseId != null) user.id = data.nurseId;
    if (data.authUserId != null) user.authUserId = data.authUserId;

    storeUser(user);
    sessionStorage.setItem(SESSION_KEYS.token, data.token);
    return true;
  } catch (error) {
    logout();
    console.error("Login failed:", error.message);
    return false;
  }
}

/**
 * Registers a user without opening a session; the user signs in afterward.
 * @param {Object} user - Names, email, password and selected role.
 * @returns {Promise<boolean>} True when the registration request succeeds.
 */
export async function signup(user) {
  try {
    await requestJson("/register", {
      method: "POST",
      authenticated: false,
      body: JSON.stringify({
        firstName: user.firstName?.trim(),
        lastName: user.lastName?.trim(),
        email: user.email?.trim(),
        password: user.password,
        confirmPassword: user.confirmPassword ?? user.password,
        role: user.role,
      }),
    });
    return true;
  } catch (error) {
    console.error("Signup failed:", error.message);
    return false;
  }
}

export const registerUser = signup;

/** Clears the existing onboarding flag after the server confirms a password change. */
export function clearMustChangePassword() {
  const user = getCurrentUser();
  if (user) storeUser({ ...user, mustChangePassword: false });
}

/**
 * Changes the signed-in user's password, email, or both.
 * @param {string} currentPassword - Confirms the account owner's identity.
 * @param {string} newPassword - Optional replacement password.
 * @param {string} newEmail - Optional replacement email.
 * @returns {Promise<{success: boolean, message?: string, error?: string}>}
 */
export async function updateAccount(currentPassword, newPassword = "", newEmail = "") {
  if (!getToken()) {
    return { success: false, error: "Session expired or invalid" };
  }

  const email = newEmail.trim();
  if (!currentPassword || (!newPassword && !email)) {
    return { success: false, error: "Provide newPassword, newEmail, or both" };
  }

  const body = { currentPassword };
  if (newPassword) body.newPassword = newPassword;
  if (email) body.newEmail = email;

  try {
    const data = await requestJson("/change-password", {
      method: "POST",
      body: JSON.stringify(body),
    });

    // The backend may issue a replacement token when the account email changes.
    if (typeof data?.token === "string" && data.token) {
      sessionStorage.setItem(SESSION_KEYS.token, data.token);
    }

    const user = getCurrentUser();
    if (user && (email || newPassword)) {
      storeUser({
        ...user,
        ...(email ? { email } : {}),
        ...(newPassword ? { mustChangePassword: false } : {}),
      });
    }
    return { success: true, message: data?.message };
  } catch (error) {
    if (error instanceof ApiError) {
      return { success: false, error: error.detail || "Failed to update account" };
    }
    console.error("Update account failed:", error.message);
    return { success: false, error: "Network or server error" };
  }
}
