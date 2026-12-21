/** Pure helpers for dashboard forms, sorting and record lookup. */

export const EMPTY_NURSE_FORM = { name: "", skills: "" };
export const EMPTY_REQUEST_FORM = {
  patient_id: "",
  patient_first_name: "",
  patient_last_name: "",
  required_skills: "",
  shift_date: "",
  duration: "",
};

export function recordId(record) {
  const id = record?.ID ?? record?.id;
  return id == null || id === "" ? null : String(id);
}

/** @returns {Array<string>} Distinct non-empty skills in entry order. */
export function splitSkills(value) {
  return [...new Set(String(value ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
}

/** Formats a timestamp in the user's local time, not UTC, for datetime-local. */
export function toLocalDateInput(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Validates and converts editor fields to the server's request format.
 * @throws {Error} If an ID, duration, name or date is missing or invalid.
 */
export function buildRequestPayload(form) {
  const patientId = Number(form.patient_id);
  const duration = Number(form.duration);
  const firstName = form.patient_first_name.trim();
  const lastName = form.patient_last_name.trim();
  const date = new Date(form.shift_date);

  if (!Number.isSafeInteger(patientId) || patientId < 1) {
    throw new Error("Patient ID must be a positive whole number.");
  }
  if (!firstName || !lastName) throw new Error("Enter the patient's first and last names.");
  if (!Number.isSafeInteger(duration) || duration < 1) {
    throw new Error("Duration must be a positive whole number of hours.");
  }
  if (!form.shift_date || Number.isNaN(date.getTime())) {
    throw new Error("Choose a valid shift date and time.");
  }

  return {
    patient_id: patientId,
    patient_first_name: firstName,
    patient_last_name: lastName,
    required_skills: splitSkills(form.required_skills),
    shift_date: date.toISOString(),
    duration,
  };
}

/** Validates nurse editor fields and converts skills to the backend array format. */
export function buildNursePayload(form) {
  const name = form.name.trim().replace(/\s+/g, " ");
  if (!name) throw new Error("Enter the nurse's full name.");
  return { name, skills: splitSkills(form.skills) };
}

/** Mirrors the current backend's deterministic email convention for new nurses. */
export const nurseEmail = (name) => `${name.trim().replace(/ /g, ".").toLowerCase()}@nurse.internal`;

/** Returns a sorted copy; unknown timestamps appear last regardless of direction. */
export function sortByDate(records, field, ascending) {
  return [...records].sort((a, b) => {
    const dateA = a[field] == null || a[field] === "" ? NaN : new Date(a[field]).getTime();
    const dateB = b[field] == null || b[field] === "" ? NaN : new Date(b[field]).getTime();
    if (Number.isNaN(dateA)) return Number.isNaN(dateB) ? 0 : 1;
    if (Number.isNaN(dateB)) return -1;
    return ascending ? dateA - dateB : dateB - dateA;
  });
}

/** Partitions the sorted request list with one pass and consistent status handling. */
export function groupRequests(records) {
  const groups = { activeRequests: [], completedRequests: [], cancelledRequests: [] };
  for (const record of records) {
    const status = String(record.status ?? "").trim().toUpperCase();
    if (status === "COMPLETED") groups.completedRequests.push(record);
    else if (status === "CANCELLED" || status === "CANCELED") groups.cancelledRequests.push(record);
    else groups.activeRequests.push(record);
  }
  return groups;
}

/** Indexes only records that have a usable ID; never joins missing identities. */
export function indexById(records) {
  const index = new Map();
  for (const record of records) {
    const id = recordId(record);
    if (id !== null) index.set(id, record);
  }
  return index;
}
