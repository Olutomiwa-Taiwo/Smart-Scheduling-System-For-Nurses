/** Shared HTTP transport for the scheduling and authentication services. */
export const API_BASE_URL =
  (process.env.REACT_APP_API_BASE_URL?.trim() || "/api").replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(status, path, detail = "") {
    super(`API Error [${status}] ${path}${detail ? `: ${detail}` : ""}`);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

/** Read a server error regardless of whether the backend returns JSON or text. */
async function readError(response) {
  try {
    if (typeof response.text === "function") {
      const text = await response.text();
      try {
        const data = JSON.parse(text);
        return typeof data.error === "string" ? data.error : "";
      } catch {
        return text.trim();
      }
    }
    const data = await response.json();
    return typeof data?.error === "string" ? data.error : "";
  } catch {
    return "";
  }
}

/**
 * Sends a JSON API request and, by default, attaches the current session token.
 * @param {string} path - Relative API endpoint, beginning with a slash.
 * @param {Object} options - Fetch options and optional authenticated flag.
 * @returns {Promise<any>} Parsed response or null for HTTP 204.
 * @throws {ApiError} For non-success HTTP responses.
 */
export async function requestJson(path, options = {}) {
  const { headers = {}, authenticated = true, ...requestOptions } = options;
  const token = authenticated ? sessionStorage.getItem("token") : null;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...requestOptions,
    headers: {
      "Content-Type": "application/json",
      ...headers,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  if (!response.ok) {
    throw new ApiError(response.status, path, await readError(response));
  }

  return response.status === 204 ? null : response.json();
}
