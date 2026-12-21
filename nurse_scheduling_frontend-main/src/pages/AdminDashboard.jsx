import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import LogoutDialog from "../components/LogoutDialog";
import {
  NursesTab, ActiveRequestsTab, CompletedRequestsTab, CancelledRequestsTab,
  ScheduledShiftsTab, BLUE_MAIN, BLUE_DARK,
} from "../components/AdminDashboardTables";
import { mockDataService } from "../services/apiservices";
import { DEFAULT_NURSE_PASSWORD, getCurrentUser, logout } from "../utils/auth";
import {
  EMPTY_NURSE_FORM, EMPTY_REQUEST_FORM, buildNursePayload, buildRequestPayload,
  groupRequests, indexById, nurseEmail, sortByDate, toLocalDateInput,
} from "../utils/dashboardUtils";

import {
  Alert,
  AppBar,
  Box,
  Button,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  Tab,
  Tabs,
  TextField,
  Toolbar,
  Typography,
} from "@mui/material";

import {
  CancelOutlined,
  ExitToApp,
  CheckCircleOutline,
  LocalHospital,
  People,
  Schedule,
  Settings,
} from "@mui/icons-material";

const SHIFTS_REFRESH_INTERVAL_SECONDS = 30;

/**
 * Renders the administrative portal for nurses, patient requests and scheduled shifts.
 * Coordinates data loading, periodic refresh, sorting and create/edit/delete dialogs.
 * @returns {JSX.Element|null} Admin portal, or null before the session is loaded.
 */
export default function AdminDashboard() {
  const [user, setUser] = useState(null);
  const [tabValue, setTabValue] = useState(0);
  const [requests, setRequests] = useState([]);
  const [nurses, setNurses] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [saving, setSaving] = useState(false);
  const isSaving = useRef(false);
  const requestVersion = useRef(0);
  const refreshing = useRef(false);
  const nextRefreshAt = useRef(0);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);

  // Nurse editor state distinguishes creating a new record from editing an existing one.
  const [nurseDialogOpen, setNurseDialogOpen] = useState(false);
  const [editingNurse, setEditingNurse] = useState(null);
  const [nurseFormData, setNurseFormData] = useState(EMPTY_NURSE_FORM);

  const [openCredentialsDialog, setOpenCredentialsDialog] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState(null);

  // Request Dialog State
  const [requestDialogOpen, setRequestDialogOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState(null);
  const [requestSortAsc, setRequestSortAsc] = useState(false);
  const [shiftSortAsc, setShiftSortAsc] = useState(false);
  const [lastShiftsUpdated, setLastShiftsUpdated] = useState(null);
  const lastShiftsUpdatedLabel = "local time";
  const [shiftsRefreshCountdown, setShiftsRefreshCountdown] = useState(
    SHIFTS_REFRESH_INTERVAL_SECONDS,
  );
  const [requestFormData, setRequestFormData] = useState(EMPTY_REQUEST_FORM);

  const navigate = useNavigate();

  /**
   * Fetches requests, nurse records and shifts concurrently, then updates dashboard state.
   * Records the last successful refresh time and resets the countdown.
   * @returns {Promise<void>}
   */
  const refreshData = useCallback(async () => {
    const version = ++requestVersion.current;
    refreshing.current = true;
    nextRefreshAt.current = Date.now() + SHIFTS_REFRESH_INTERVAL_SECONDS * 1000;
    setShiftsRefreshCountdown(SHIFTS_REFRESH_INTERVAL_SECONDS);
    setLoading(true);
    setLoadError("");
    try {
      const [reqData, nurseData, shiftData] = await Promise.all([
        mockDataService.getRequests(),
        mockDataService.getUsersByRole("nurse"),
        mockDataService.getShifts(),
      ]);
      // A newer refresh or unmount invalidates older results.
      if (version !== requestVersion.current) return;
      if (![reqData, nurseData, shiftData].every(Array.isArray)) {
        throw new TypeError("Invalid dashboard response");
      }
      setRequests(reqData);
      setNurses(nurseData);
      setShifts(shiftData);
      setLastShiftsUpdated(new Date());
    } catch (err) {
      if (version === requestVersion.current) {
        console.error("Failed to fetch data:", err);
        setLoadError("Unable to refresh dashboard data. Please try again.");
      }
    } finally {
      if (version === requestVersion.current) {
        refreshing.current = false;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const currentUser = getCurrentUser();
    if (!currentUser || currentUser.role !== "admin") {
      navigate("/");
      return;
    }
    setUser(currentUser);
    refreshData();
    return () => {
      requestVersion.current += 1;
      refreshing.current = false;
    };
  }, [navigate, refreshData]);

  // Keep the state updater pure and never start a second automatic refresh
  // while the current one is pending.
  useEffect(() => {
    if (!user) return;
    const intervalId = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((nextRefreshAt.current - Date.now()) / 1000));
      if (seconds === 0 && !refreshing.current) refreshData();
      else setShiftsRefreshCountdown(seconds);
    }, 1000);
    return () => clearInterval(intervalId);
  }, [user, refreshData]);

  /** Clears the session and navigates back to the login screen. */
  const handleLogoutConfirm = () => {
    logout();
    navigate("/");
  };
  const handleTabChange = (_, v) => setTabValue(v);
  const closeCredentialsDialog = () => {
    setOpenCredentialsDialog(false);
    setCreatedCredentials(null);
  };

  // ── Nurse Handlers ────────────────────────────────────────────────────────
  /**
   * Opens the nurse editor with existing values or a blank create form.
   * @param {Object|null} nurse - Nurse being edited, or null for a new profile.
   */
  const handleOpenNurseDialog = (nurse = null) => {
    setActionError("");
    if (nurse) {
      setEditingNurse(nurse);
      setNurseFormData({
        name: nurse.name,
        skills: Array.isArray(nurse.skills)
          ? nurse.skills.join(", ")
          : nurse.skills || nurse.specialty || "",
      });
    } else {
      setEditingNurse(null);
      setNurseFormData(EMPTY_NURSE_FORM);
    }
    setNurseDialogOpen(true);
  };

  /**
   * Validates nurse fields and saves the selected record.
   * The backend already creates the nurse profile and login in one transaction.
   */
  const handleSaveNurse = async () => {
    if (isSaving.current) return;
    setActionError("");
    isSaving.current = true;
    setSaving(true);
    try {
      const payload = buildNursePayload(nurseFormData);
      if (editingNurse) {
        await mockDataService.updateNurse(editingNurse.id ?? editingNurse.ID, payload);
      } else {
        // Avoid requesting another account with the same generated email.
        const email = nurseEmail(payload.name);
        if (nurses.some((nurse) => nurseEmail(nurse.name ?? "") === email)) {
          throw new Error("A nurse with this name is already listed.");
        }
        await mockDataService.createNurse(payload);
        setCreatedCredentials({ email, password: DEFAULT_NURSE_PASSWORD });
        setOpenCredentialsDialog(true);
      }
      setNurseDialogOpen(false);
      await refreshData();
    } catch (err) {
      console.error("Failed to save nurse:", err);
      setActionError(err.message || "Unable to save the nurse.");
    } finally {
      isSaving.current = false;
      setSaving(false);
    }
  };

  /**
   * Requests confirmation before deleting the selected nurse, then refreshes the dashboard.
   * @param {string|number} id - Nurse record identifier.
   * @returns {Promise<void>}
   */
  const handleDeleteNurse = async (id) => {
    if (isSaving.current || !window.confirm("Are you sure you want to delete this nurse?")) return;
    setActionError("");
    if (id == null || id === "") {
      setActionError("This nurse has no valid record ID.");
      return;
    }
    isSaving.current = true;
    setSaving(true);
    try {
      await mockDataService.deleteNurse(id);
      await refreshData();
    } catch (err) {
      console.error("Failed to delete nurse:", err);
      setActionError("Unable to delete the nurse.");
    } finally {
      isSaving.current = false;
      setSaving(false);
    }
  };

  // ── Request Handlers ──────────────────────────────────────────────────────
  /**
   * Populates the patient-request editor from a record or resets it for a new request.
   * @param {Object|null} req - Request to edit, or null for a new request.
   */
  const handleOpenRequestDialog = (req = null) => {
    setActionError("");
    if (req) {
      setEditingRequest(req);
      setRequestFormData({
        patient_id: req.patient_id,
        patient_first_name: req.patient_first_name,
        patient_last_name: req.patient_last_name,
        required_skills: Array.isArray(req.required_skills)
          ? req.required_skills.join(", ")
          : req.required_skills || "",
        // Format the stored date for the datetime-local input.
        shift_date: toLocalDateInput(req.shift_date),
        duration: req.duration,
      });
    } else {
      setEditingRequest(null);
      setRequestFormData(EMPTY_REQUEST_FORM);
    }
    setRequestDialogOpen(true);
  };

  /**
   * Converts form values into the backend request shape and creates or updates the record.
   * @returns {Promise<void>}
   */
  const handleSaveRequest = async () => {
    if (isSaving.current) return;
    setActionError("");
    isSaving.current = true;
    setSaving(true);
    try {
      // Validate before converting to ISO or performing a network request.
      const payload = buildRequestPayload(requestFormData);
      if (editingRequest) {
        await mockDataService.updateRequest(editingRequest.ID ?? editingRequest.id, payload);
      } else {
        await mockDataService.createRequest(payload);
      }
      setRequestDialogOpen(false);
      await refreshData();
    } catch (err) {
      console.error("Failed to save request:", err);
      setActionError(err.message || "Unable to save the request.");
    } finally {
      isSaving.current = false;
      setSaving(false);
    }
  };

  /**
   * Deletes a patient request after confirmation, then reloads the dashboard data.
   * @param {string|number} id - Patient request identifier.
   * @returns {Promise<void>}
   */
  const handleDeleteRequest = async (id) => {
    if (isSaving.current || !window.confirm("Are you sure you want to delete this request?")) return;
    setActionError("");
    if (id == null || id === "") {
      setActionError("This request has no valid record ID.");
      return;
    }
    isSaving.current = true;
    setSaving(true);
    try {
      await mockDataService.deleteRequest(id);
      await refreshData();
    } catch (err) {
      console.error("Failed to delete request:", err);
      setActionError("Unable to delete the request.");
    } finally {
      isSaving.current = false;
      setSaving(false);
    }
  };

  // Derive sorted and grouped views without mutating or duplicating source state.
  const sortedRequests = useMemo(
    () => sortByDate(requests, "shift_date", requestSortAsc),
    [requests, requestSortAsc],
  );
  const sortedShifts = useMemo(
    () => sortByDate(shifts, "start_date_time", shiftSortAsc),
    [shifts, shiftSortAsc],
  );
  const { activeRequests, completedRequests, cancelledRequests } = useMemo(
    () => groupRequests(sortedRequests),
    [sortedRequests],
  );

  // Index records once so rendering each shift does not scan both lists again.
  const nursesById = useMemo(() => indexById(nurses), [nurses]);
  const requestsById = useMemo(() => indexById(requests), [requests]);

  const toggleRequestSort = () => setRequestSortAsc((prev) => !prev);
  const toggleShiftSort = () => setShiftSortAsc((prev) => !prev);
  // ── Helpers ───────────────────────────────────────────────────────────────
  /**
   * Resolves a nurse identifier to a display name, using fallback labels when necessary.
   * @param {string|number} id - Nurse identifier referenced by a shift.
   * @returns {string} Name or fallback label for the table.
   */
  const getNurseName = (id) => {
    const nurse = id == null || id === "" ? null : nursesById.get(String(id));
    if (!nurse) return "Unassigned nurse";

    return (
      nurse.name ||
      `${nurse.first_name || ""} ${nurse.last_name || ""}`.trim() ||
      `${nurse.firstName || ""} ${nurse.lastName || ""}`.trim() ||
      "Unnamed nurse"
    );
  };
  /**
   * Builds a patient display name, falling back to the patient identifier.
   * @param {Object} req - Patient request containing identity fields.
   * @returns {string} Patient name or identifier-based label.
   */
  const getPatientName = (req) =>
    `${req.patient_first_name || ""} ${req.patient_last_name || ""}`.trim() ||
    `Patient #${req.patient_id}`;

  if (!user) return null;

  return (
    <Box sx={{ flexGrow: 1, minHeight: "100vh", bgcolor: "#f0f7ff" }}>
      {/* ── AppBar ── */}
      <AppBar position="static" elevation={0} sx={{ bgcolor: BLUE_MAIN }}>
        <Toolbar>
          <LocalHospital sx={{ mr: 2 }} />
          <Typography
            variant="h6"
            component="div"
            sx={{ flexGrow: 1, fontWeight: 600 }}
          >
            MedCare Admin Portal
          </Typography>
          <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
            <Typography variant="subtitle2">{user.name}</Typography>
            <Button
              color="inherit"
              onClick={() => navigate("/settings")}
              startIcon={<Settings />}
            >
              Settings
            </Button>
            <Button
              color="inherit"
              onClick={() => setLogoutDialogOpen(true)}
              startIcon={<ExitToApp />}
            >
              Logout
            </Button>
          </Box>
        </Toolbar>

        {/* ── Tab band ── */}
        <Box sx={{ bgcolor: BLUE_DARK }}>
          <Container maxWidth="lg">
            <Tabs
              value={tabValue}
              onChange={handleTabChange}
              textColor="inherit"
              TabIndicatorProps={{
                style: {
                  backgroundColor: "#80d8ff",
                  height: 3,
                  borderRadius: "3px 3px 0 0",
                },
              }}
              sx={{
                "& .MuiTab-root": {
                  minHeight: 52,
                  fontWeight: 500,
                  fontSize: "0.875rem",
                  textTransform: "none",
                  letterSpacing: 0.3,
                  opacity: 0.72,
                  px: 3,
                  gap: 0.75,
                  "&.Mui-selected": { opacity: 1, fontWeight: 600 },
                },
              }}
            >
              <Tab
                icon={<People fontSize="small" />}
                iconPosition="start"
                label="Nurses"
              />
              <Tab
                icon={<LocalHospital fontSize="small" />}
                iconPosition="start"
                label="Active Requests"
              />
              <Tab
                icon={<Schedule fontSize="small" />}
                iconPosition="start"
                label="Scheduled Requests"
              />
              <Tab
                icon={<CheckCircleOutline fontSize="small" />}
                iconPosition="start"
                label="Completed Requests"
              />
              <Tab
                icon={<CancelOutlined fontSize="small" />}
                iconPosition="start"
                label="Cancelled Requests"
              />
            </Tabs>
          </Container>
        </Box>
      </AppBar>

      {/* ── Main Content ── */}
      {loadError && <Alert severity="error" sx={{ mx: 2, mt: 2 }}
        action={<Button color="inherit" onClick={refreshData}>Retry</Button>}>
        {loadError}
      </Alert>}
      {actionError && !nurseDialogOpen && !requestDialogOpen &&
        <Alert severity="error" sx={{ mx: 2, mt: 2 }}
          onClose={() => setActionError("")}>{actionError}</Alert>}

      <Container maxWidth="lg" sx={{ mt: 6, mb: 4 }}>
        {/* ── Nurses Tab ── */}
        {tabValue === 0 && (
          <NursesTab
            nurses={nurses}
            loading={loading}
            handleOpenNurseDialog={handleOpenNurseDialog}
            handleDeleteNurse={handleDeleteNurse}
          />
        )}

        {/* ── Active Requests Tab ── */}
        {tabValue === 1 && (
          <ActiveRequestsTab
            activeRequests={activeRequests}
            loading={loading}
            getPatientName={getPatientName}
            handleOpenRequestDialog={handleOpenRequestDialog}
            handleDeleteRequest={handleDeleteRequest}
            requestSortAsc={requestSortAsc}
            toggleRequestSort={toggleRequestSort}
          />
        )}

        {/* ── Completed Requests Tab ── */}
        {tabValue === 3 && (
          <CompletedRequestsTab
            completedRequests={completedRequests}
            loading={loading}
            getPatientName={getPatientName}
          />
        )}

        {/* ── Cancelled Requests Tab ── */}
        {tabValue === 4 && (
          <CancelledRequestsTab
            cancelledRequests={cancelledRequests}
            loading={loading}
            getPatientName={getPatientName}
          />
        )}

        {/* ── Shifts Tab ── */}
        {tabValue === 2 && (
          <ScheduledShiftsTab
            shifts={shifts}
            sortedShifts={sortedShifts}
            loading={loading}
            getNurseName={getNurseName}
            getPatientName={getPatientName}
            requestsById={requestsById}
            shiftSortAsc={shiftSortAsc}
            toggleShiftSort={toggleShiftSort}
            lastShiftsUpdated={lastShiftsUpdated}
            lastShiftsUpdatedLabel={lastShiftsUpdatedLabel}
            shiftsRefreshCountdown={shiftsRefreshCountdown}
          />
        )}
      </Container>

      {/* ── Nurse Dialog ── */}
      <Dialog
        open={nurseDialogOpen}
        onClose={() => { if (!saving) setNurseDialogOpen(false); }}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {editingNurse ? "Edit Nurse" : "Add New Nurse"}
        </DialogTitle>
        <DialogContent dividers>
          {actionError && <Alert severity="error" sx={{ mb: 2 }}>{actionError}</Alert>}

          <TextField
            fullWidth
            label="Full Name"
            sx={{ mb: 2, mt: 1 }}
            value={nurseFormData.name}
            onChange={(e) =>
              setNurseFormData({ ...nurseFormData, name: e.target.value })
            }
          />
          <TextField
            fullWidth
            label="Skills (comma separated)"
            helperText="e.g. IV, Wound Care, Pediatrics"
            value={nurseFormData.skills}
            onChange={(e) =>
              setNurseFormData({ ...nurseFormData, skills: e.target.value })
            }
          />
        </DialogContent>
        <DialogActions>
          <Button disabled={saving} onClick={() => setNurseDialogOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleSaveNurse}
            disabled={saving}
            sx={{ bgcolor: BLUE_MAIN, "&:hover": { bgcolor: BLUE_DARK } }}
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Request Dialog ── */}
      <Dialog
        open={requestDialogOpen}
        onClose={() => { if (!saving) setRequestDialogOpen(false); }}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {editingRequest ? "Edit Request" : "New Nursing Request"}
        </DialogTitle>
        <DialogContent dividers>
          {actionError && <Alert severity="error" sx={{ mb: 2 }}>{actionError}</Alert>}

          <Grid container spacing={2} sx={{ mt: 1 }}>
            <Grid item xs={4}>
              <TextField
                fullWidth
                label="Patient ID"
                type="number"
                value={requestFormData.patient_id}
                onChange={(e) =>
                  setRequestFormData({
                    ...requestFormData,
                    patient_id: e.target.value,
                  })
                }
              />
            </Grid>
            <Grid item xs={4}>
              <TextField
                fullWidth
                label="First Name"
                value={requestFormData.patient_first_name}
                onChange={(e) =>
                  setRequestFormData({
                    ...requestFormData,
                    patient_first_name: e.target.value,
                  })
                }
              />
            </Grid>
            <Grid item xs={4}>
              <TextField
                fullWidth
                label="Last Name"
                value={requestFormData.patient_last_name}
                onChange={(e) =>
                  setRequestFormData({
                    ...requestFormData,
                    patient_last_name: e.target.value,
                  })
                }
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Required Skills"
                value={requestFormData.required_skills}
                onChange={(e) =>
                  setRequestFormData({
                    ...requestFormData,
                    required_skills: e.target.value,
                  })
                }
              />
            </Grid>
            <Grid item xs={8}>
              <TextField
                fullWidth
                label="Shift Date & Time"
                type="datetime-local"
                InputLabelProps={{ shrink: true }}
                value={requestFormData.shift_date}
                onChange={(e) =>
                  setRequestFormData({
                    ...requestFormData,
                    shift_date: e.target.value,
                  })
                }
              />
            </Grid>
            <Grid item xs={4}>
              <TextField
                fullWidth
                label="Duration (hrs)"
                type="number"
                value={requestFormData.duration}
                onChange={(e) =>
                  setRequestFormData({
                    ...requestFormData,
                    duration: e.target.value,
                  })
                }
              />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button disabled={saving} onClick={() => setRequestDialogOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleSaveRequest}
            disabled={saving}
            sx={{ bgcolor: BLUE_MAIN, "&:hover": { bgcolor: BLUE_DARK } }}
          >
            {editingRequest ? "Save" : "Create"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Credentials Created Dialog */}
      <Dialog
        open={openCredentialsDialog}
        onClose={closeCredentialsDialog}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle sx={{ color: "#0288d1", fontWeight: "bold" }}>
          Nurse Created Successfully!
        </DialogTitle>
        <DialogContent>
          <Typography variant="body1" sx={{ mb: 2 }}>
            The nurse profile was created. For a newly provisioned account, share
            the onboarding credentials securely. Existing accounts may already have a different password:
          </Typography>
          {createdCredentials && (
            <Box
              sx={{
                bgcolor: "#e1f5fe",
                p: 2,
                borderRadius: 2,
                border: "1px solid #0288d1",
              }}
            >
              <Typography variant="body2">
                <strong>Email:</strong> {createdCredentials.email}
              </Typography>
              <Typography variant="body2" sx={{ mt: 1 }}>
                <strong>Password:</strong> {createdCredentials.password}
              </Typography>
            </Box>
          )}
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block", mt: 2 }}
          >
            The nurse must change this password on their next login.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={closeCredentialsDialog}
            variant="contained"
            sx={{ bgcolor: "#0288d1", "&:hover": { bgcolor: "#01579b" } }}
          >
            Done
          </Button>
        </DialogActions>
      </Dialog>

      <LogoutDialog
        open={logoutDialogOpen}
        onClose={() => setLogoutDialogOpen(false)}
        onConfirm={handleLogoutConfirm}
      />
    </Box>
  );
}
