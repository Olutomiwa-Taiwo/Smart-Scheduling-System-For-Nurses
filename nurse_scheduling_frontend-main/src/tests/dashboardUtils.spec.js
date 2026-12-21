import {
  buildNursePayload, buildRequestPayload, groupRequests,
  indexById, toLocalDateInput, sortByDate,
} from "../utils/dashboardUtils";

const validRequest = {
  patient_id: "12",
  patient_first_name: " Jane ",
  patient_last_name: "Doe",
  required_skills: "ICU, ER, ICU",
  shift_date: "2027-02-01T13:15",
  duration: "4",
};

test("converts validated form fields to the backend format", () => {
  expect(buildRequestPayload(validRequest)).toEqual({
    patient_id: 12, patient_first_name: "Jane", patient_last_name: "Doe",
    required_skills: ["ICU", "ER"], duration: 4,
    shift_date: new Date(validRequest.shift_date).toISOString(),
  });
});

test.each([
  ["patient_id", ""], ["patient_id", "-2"], ["patient_id", "2.5"],
  ["duration", "0"], ["duration", "3.5"], ["shift_date", "invalid"],
  ["patient_first_name", ""],
])("rejects invalid %s value %s", (field, value) => {
  expect(() => buildRequestPayload({ ...validRequest, [field]: value })).toThrow();
});

test("preserves the local time when editing a stored timestamp", () => {
  const local = new Date(2027, 1, 1, 13, 15);
  expect(toLocalDateInput(local.toISOString())).toBe("2027-02-01T13:15");
});

test("normalizes names and deduplicates skills", () => {
  expect(buildNursePayload({ name: " Jane   Doe ", skills: "ER, ICU, ER" }))
    .toEqual({ name: "Jane Doe", skills: ["ER", "ICU"] });
  expect(() => buildNursePayload({ name: "  ", skills: "" })).toThrow();
});

test("sorts without changing input and puts invalid dates last", () => {
  const records = [{ date: "bad" }, { date: "2026-01-02" }, { date: "2026-01-01" }];
  expect(sortByDate(records, "date", true).map((r) => r.date))
    .toEqual(["2026-01-01", "2026-01-02", "bad"]);
  expect(records[0].date).toBe("bad");
});

test("partitions statuses and excludes missing IDs from indexes", () => {
  const records = [{ ID: 1, status: " completed " }, { id: "2", status: "Canceled" }, { status: "PENDING" }];
  expect(groupRequests(records)).toEqual({
    activeRequests: [records[2]], completedRequests: [records[0]], cancelledRequests: [records[1]],
  });
  expect(indexById(records).size).toBe(2);
  expect(indexById(records).get("1")).toBe(records[0]);
});
