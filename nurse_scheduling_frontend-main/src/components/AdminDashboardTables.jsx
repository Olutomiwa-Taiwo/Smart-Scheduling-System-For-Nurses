import {
  Add,
  Delete,
  Edit,
} from "@mui/icons-material";

import {
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  IconButton,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from "@mui/material";

// ── Light-blue palette constants ─────────────────────────────────────────────
export const BLUE_MAIN = "#0288d1"; // AppBar
export const BLUE_DARK = "#01579b"; // Tab band
const BLUE_LIGHT = "#e1f5fe"; // Table header bg
const BLUE_AVATAR = "#0288d1"; // Avatar bg (nurses)
const TEAL_AVATAR = "#00838f"; // Avatar bg (patients / shifts)

// Avatar with initials
const InitialsAvatar = ({ name, bgColor }) => (
  <Avatar
    sx={{
      bgcolor: bgColor,
      width: 32,
      height: 32,
      fontSize: "0.75rem",
      fontWeight: 700,
    }}
  >
    {name?.charAt(0)?.toUpperCase() || "?"}
  </Avatar>
);

// Shared empty/loading states
const LoadingRow = ({ cols }) => (
  <TableRow>
    <TableCell colSpan={cols} align="center" sx={{ py: 4 }}>
      <CircularProgress size={28} sx={{ color: BLUE_MAIN }} />
    </TableCell>
  </TableRow>
);
const EmptyRow = ({ cols, msg }) => (
  <TableRow>
    <TableCell colSpan={cols} align="center" sx={{ py: 3 }}>
      <Typography color="text.secondary">{msg}</Typography>
    </TableCell>
  </TableRow>
);


/** Displays the nurses tab. Data and actions are provided by the parent. */
export function NursesTab({
  nurses, loading, handleOpenNurseDialog, handleDeleteNurse,
}) {
  return (
    <Box>
      <Box
        sx={{
          mb: 4,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
        }}
      >
        <Box>
          <Typography
            variant="h4"
            color="text.primary"
            fontWeight={700}
            gutterBottom
          >
            Nurse Management
          </Typography>
          <Typography variant="subtitle1" color="text.secondary">
            Add, edit, and manage nurses on the platform.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<Add />}
          onClick={() => handleOpenNurseDialog()}
          sx={{
            mb: 0.5,
            bgcolor: BLUE_MAIN,
            "&:hover": { bgcolor: BLUE_DARK },
          }}
        >
          Add Nurse
        </Button>
      </Box>

      <Card sx={{ borderRadius: 3, overflow: "hidden" }}>
        <CardContent sx={{ p: 0 }}>
          <TableContainer component={Paper} elevation={0}>
            <Table sx={{ minWidth: 650 }}>
              <TableHead sx={{ bgcolor: BLUE_LIGHT }}>
                <TableRow>
                  <TableCell sx={{ fontWeight: 600, color: BLUE_DARK }}>
                    Name
                  </TableCell>
                  <TableCell sx={{ fontWeight: 600, color: BLUE_DARK }}>
                    Skills
                  </TableCell>
                  <TableCell sx={{ fontWeight: 600, color: BLUE_DARK }}>
                    Status
                  </TableCell>
                  <TableCell
                    sx={{ fontWeight: 600, color: BLUE_DARK }}
                    align="right"
                  >
                    Actions
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <LoadingRow cols={4} />
                ) : nurses.length === 0 ? (
                  <EmptyRow cols={4} msg="No nurses found." />
                ) : (
                  nurses.map((n) => (
                    <TableRow key={n.id || n.ID} hover>
                      <TableCell>
                        <Box
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            gap: 2,
                          }}
                        >
                          <InitialsAvatar
                            name={n.name}
                            bgColor={BLUE_AVATAR}
                          />
                          <Typography
                            variant="subtitle2"
                            fontWeight={600}
                          >
                            {n.name}
                          </Typography>
                        </Box>
                      </TableCell>
                      <TableCell>
                        {Array.isArray(n.skills)
                          ? n.skills.join(", ")
                          : n.specialty || "No skills listed"}
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={n.available ? "Available" : "On Shift"}
                          color={n.available ? "success" : "default"}
                          size="small"
                        />
                      </TableCell>
                      <TableCell align="right">
                        <Tooltip title="Edit">
                          <IconButton
                            onClick={() => handleOpenNurseDialog(n)}
                            size="small"
                            sx={{ color: BLUE_MAIN }}
                          >
                            <Edit fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete">
                          <IconButton
                            onClick={() =>
                              handleDeleteNurse(n.id || n.ID)
                            }
                            color="error"
                            size="small"
                          >
                            <Delete fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>
    </Box>
  );
}

/** Displays the active requests tab. Data and actions are provided by the parent. */
export function ActiveRequestsTab({
  activeRequests, loading, getPatientName, handleOpenRequestDialog, handleDeleteRequest, requestSortAsc, toggleRequestSort,
}) {
  return (
    <Box>
      <Box
        sx={{
          mb: 4,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
        }}
      >
        <Box>
          <Typography
            variant="h4"
            color="text.primary"
            fontWeight={700}
            gutterBottom
          >
            Active Clinic Requests
          </Typography>
          <Typography variant="subtitle1" color="text.secondary">
            Review and manage open and in-progress nursing requests.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<Add />}
          onClick={() => handleOpenRequestDialog()}
          sx={{
            mb: 0.5,
            bgcolor: BLUE_MAIN,
            "&:hover": { bgcolor: BLUE_DARK },
          }}
        >
          Create Request
        </Button>
      </Box>

      <Card sx={{ borderRadius: 3, overflow: "hidden" }}>
        <CardContent sx={{ p: 0 }}>
          <TableContainer component={Paper} elevation={0}>
            <Table sx={{ minWidth: 650 }}>
              <TableHead sx={{ bgcolor: BLUE_LIGHT }}>
                <TableRow>
                  {[
                    "ID",
                    "Patient",
                    "Requirements",
                    "Date & Time",
                    "Duration",
                    "Status",
                    "Actions",
                  ].map((h, i) => (
                    <TableCell
                      key={h}
                      sx={{
                        fontWeight: 600,
                        color: BLUE_DARK,
                        cursor:
                          h === "Date & Time" ? "pointer" : "default",
                      }}
                      align={i === 6 ? "right" : "left"}
                      onClick={
                        h === "Date & Time"
                          ? toggleRequestSort
                          : undefined
                      }
                    >
                      {h}{" "}
                      {h === "Date & Time"
                        ? requestSortAsc
                          ? "▲"
                          : "▼"
                        : ""}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <LoadingRow cols={7} />
                ) : activeRequests.length === 0 ? (
                  <EmptyRow cols={7} msg="No active requests found." />
                ) : (
                  activeRequests.map((r) => (
                    <TableRow key={r.ID || r.id} hover>
                      <TableCell>
                        <Typography
                          variant="body2"
                          color="text.secondary"
                        >
                          #{r.ID || r.id}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Box
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            gap: 2,
                          }}
                        >
                          <InitialsAvatar
                            name={r.patient_first_name}
                            bgColor={TEAL_AVATAR}
                          />
                          <Typography
                            variant="subtitle2"
                            fontWeight={600}
                          >
                            {getPatientName(r)}
                          </Typography>
                        </Box>
                      </TableCell>
                      <TableCell>
                        {Array.isArray(r.required_skills)
                          ? r.required_skills.join(", ")
                          : r.required_skills}
                      </TableCell>
                      <TableCell>
                        {new Date(r.shift_date).toLocaleString()}
                      </TableCell>
                      <TableCell>{r.duration}h</TableCell>
                      <TableCell>
                        <Chip
                          label={r.status}
                          color={
                            r.status === "COMPLETED"
                              ? "success"
                              : r.status === "PENDING"
                                ? "warning"
                                : "primary"
                          }
                          size="small"
                        />
                      </TableCell>
                      <TableCell align="right">
                        <Tooltip title="Edit">
                          <IconButton
                            onClick={() => handleOpenRequestDialog(r)}
                            size="small"
                            sx={{ color: BLUE_MAIN }}
                          >
                            <Edit fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete">
                          <IconButton
                            onClick={() =>
                              handleDeleteRequest(r.ID || r.id)
                            }
                            color="error"
                            size="small"
                          >
                            <Delete fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>
    </Box>
  );
}

/** Displays the completed requests tab. Data and actions are provided by the parent. */
export function CompletedRequestsTab({
  completedRequests, loading, getPatientName,
}) {
  return (
    <Box>
      <Box sx={{ mb: 4 }}>
        <Typography
          variant="h4"
          color="text.primary"
          fontWeight={700}
          gutterBottom
        >
          Completed Requests
        </Typography>
        <Typography variant="subtitle1" color="text.secondary">
          Historical view of completed nursing requests.
        </Typography>
      </Box>

      <Card sx={{ borderRadius: 3, overflow: "hidden" }}>
        <CardContent sx={{ p: 0 }}>
          <TableContainer component={Paper} elevation={0}>
            <Table sx={{ minWidth: 650 }}>
              <TableHead sx={{ bgcolor: BLUE_LIGHT }}>
                <TableRow>
                  {["ID", "Patient", "Requirements", "Date & Time", "Duration", "Status"].map(
                    (h) => (
                      <TableCell key={h} sx={{ fontWeight: 600, color: BLUE_DARK }}>
                        {h}
                      </TableCell>
                    ),
                  )}
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <LoadingRow cols={6} />
                ) : completedRequests.length === 0 ? (
                  <EmptyRow cols={6} msg="No completed requests found." />
                ) : (
                  completedRequests.map((r) => (
                    <TableRow key={r.ID || r.id} hover>
                      <TableCell>
                        <Typography variant="body2" color="text.secondary">
                          #{r.ID || r.id}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                          <InitialsAvatar
                            name={r.patient_first_name}
                            bgColor={TEAL_AVATAR}
                          />
                          <Typography variant="subtitle2" fontWeight={600}>
                            {getPatientName(r)}
                          </Typography>
                        </Box>
                      </TableCell>
                      <TableCell>
                        {Array.isArray(r.required_skills)
                          ? r.required_skills.join(", ")
                          : r.required_skills}
                      </TableCell>
                      <TableCell>{new Date(r.shift_date).toLocaleString()}</TableCell>
                      <TableCell>{r.duration}h</TableCell>
                      <TableCell>
                        <Chip label={r.status} color="success" size="small" />
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>
    </Box>
  );
}

/** Displays the cancelled requests tab. Data and actions are provided by the parent. */
export function CancelledRequestsTab({
  cancelledRequests, loading, getPatientName,
}) {
  return (
    <Box>
      <Box sx={{ mb: 4 }}>
        <Typography
          variant="h4"
          color="text.primary"
          fontWeight={700}
          gutterBottom
        >
          Cancelled Requests
        </Typography>
        <Typography variant="subtitle1" color="text.secondary">
          Historical view of cancelled nursing requests.
        </Typography>
      </Box>

      <Card sx={{ borderRadius: 3, overflow: "hidden" }}>
        <CardContent sx={{ p: 0 }}>
          <TableContainer component={Paper} elevation={0}>
            <Table sx={{ minWidth: 650 }}>
              <TableHead sx={{ bgcolor: BLUE_LIGHT }}>
                <TableRow>
                  {[
                    "ID",
                    "Patient",
                    "Requirements",
                    "Date & Time",
                    "Duration",
                    "Status",
                    "Reason",
                  ].map(
                    (h) => (
                      <TableCell key={h} sx={{ fontWeight: 600, color: BLUE_DARK }}>
                        {h}
                      </TableCell>
                    ),
                  )}
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <LoadingRow cols={7} />
                ) : cancelledRequests.length === 0 ? (
                  <EmptyRow cols={7} msg="No cancelled requests found." />
                ) : (
                  cancelledRequests.map((r) => (
                    <TableRow key={r.ID || r.id} hover>
                      <TableCell>
                        <Typography variant="body2" color="text.secondary">
                          #{r.ID || r.id}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                          <InitialsAvatar
                            name={r.patient_first_name}
                            bgColor={TEAL_AVATAR}
                          />
                          <Typography variant="subtitle2" fontWeight={600}>
                            {getPatientName(r)}
                          </Typography>
                        </Box>
                      </TableCell>
                      <TableCell>
                        {Array.isArray(r.required_skills)
                          ? r.required_skills.join(", ")
                          : r.required_skills}
                      </TableCell>
                      <TableCell>{new Date(r.shift_date).toLocaleString()}</TableCell>
                      <TableCell>{r.duration}h</TableCell>
                      <TableCell>
                        <Chip label={r.status} color="error" size="small" />
                      </TableCell>
                      <TableCell>Couldn&apos;t complete the request</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>
    </Box>
  );
}

/** Displays the scheduled shifts tab. Data and actions are provided by the parent. */
export function ScheduledShiftsTab({
  shifts, sortedShifts, loading, getNurseName, getPatientName, requestsById, shiftSortAsc, toggleShiftSort, lastShiftsUpdated, lastShiftsUpdatedLabel, shiftsRefreshCountdown,
}) {
  return (
    <Box>
      <Box sx={{ mb: 4 }}>
        <Typography
          variant="h4"
          color="text.primary"
          fontWeight={700}
          gutterBottom
        >
          Active & Upcoming Shifts
        </Typography>
        <Typography variant="subtitle1" color="text.secondary">
          Overview of all scheduled and ongoing nurse shifts.
        </Typography>
        <Typography variant="caption" color="text.secondary">
          Last updated:{" "}
          {lastShiftsUpdated
            ? `${lastShiftsUpdated.toLocaleTimeString()} (${lastShiftsUpdatedLabel}) - next refresh in ${shiftsRefreshCountdown}s`
            : `Waiting for first refresh... (${lastShiftsUpdatedLabel}) - refresh in ${shiftsRefreshCountdown}s`}
        </Typography>
      </Box>

      <Card sx={{ borderRadius: 3, overflow: "hidden" }}>
        <CardContent sx={{ p: 0 }}>
          <TableContainer component={Paper} elevation={0}>
            <Table sx={{ minWidth: 650 }}>
              <TableHead sx={{ bgcolor: BLUE_LIGHT }}>
                <TableRow>
                  {["Nurse", "Patient", "Timing", "Duration"].map((h) => (
                    <TableCell
                      key={h}
                      sx={{
                        fontWeight: 600,
                        color: BLUE_DARK,
                        cursor: h === "Timing" ? "pointer" : "default",
                      }}
                      onClick={
                        h === "Timing" ? toggleShiftSort : undefined
                      }
                    >
                      {h}{" "}
                      {h === "Timing" ? (shiftSortAsc ? "▲" : "▼") : ""}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <LoadingRow cols={4} />
                ) : shifts.length === 0 ? (
                  <EmptyRow cols={4} msg="No shifts scheduled yet." />
                ) : (
                  sortedShifts.map((s) => {
                    // Join the shift to its request for the patient display name.
                    const req = s.request_id == null
                      ? null : requestsById.get(String(s.request_id));
                    const nurseName = getNurseName(s.nurse_id);
                    return (
                      <TableRow key={s.ID || s.id} hover>
                        <TableCell>
                          <Box
                            sx={{
                              display: "flex",
                              alignItems: "center",
                              gap: 2,
                            }}
                          >
                            <InitialsAvatar
                              name={nurseName}
                              bgColor={BLUE_AVATAR}
                            />
                            <Typography
                              variant="subtitle2"
                              fontWeight={600}
                            >
                              {nurseName}
                            </Typography>
                          </Box>
                        </TableCell>
                        <TableCell>
                          {req
                            ? getPatientName(req)
                            : `Request #${s.request_id}`}
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2">
                            {new Date(s.start_date_time).toLocaleString()}
                          </Typography>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                          >
                            to{" "}
                            {new Date(
                              s.end_date_time,
                            ).toLocaleTimeString()}
                          </Typography>
                        </TableCell>
                        <TableCell>{req ? req.duration : "?"}h</TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>
    </Box>
  );
}
