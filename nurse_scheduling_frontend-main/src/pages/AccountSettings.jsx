import { ArrowBack, LocalHospital } from "@mui/icons-material";
import {
  Alert,
  AppBar,
  Box,
  Button,
  Card,
  CardContent,
  Container,
  IconButton,
  TextField,
  Toolbar,
  Typography,
} from "@mui/material";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { updateAccount } from "../utils/auth";
import { isValidEmail, MIN_PASSWORD_LENGTH } from "../utils/formValidation";

/**
 * Renders the account settings form for password and email changes.
 * @returns {JSX.Element} Account settings page with submission feedback.
 */
export default function AccountSettings() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const submitting = useRef(false);

  /**
   * Validates the requested account changes and submits them to the authentication utility.
   * Clears input fields on success and displays the returned error on failure.
   * @param {React.FormEvent} e - Account settings form submission event.
   * @returns {Promise<void>}
   */
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting.current) return;
    const email = newEmail.trim();
    setMessage("");
    setError("");

    if (!currentPassword) {
      setError("Current Password is required");
      return;
    }

    // At least one account field must change; either field may be left blank.
    if (!newPassword && !email) {
      setError("Provide a new Password, new Email, or both");
      return;
    }

    if (newPassword && newPassword.length < MIN_PASSWORD_LENGTH) {
      setError("New password must be at least 6 characters");
      return;
    }

    if (email && !isValidEmail(email)) {
      setError("Enter a valid new email address.");
      return;
    }

    submitting.current = true;
    setLoading(true);
    try {
      const result = await updateAccount(currentPassword, newPassword, email);
      // Clear sensitive values only after the server confirms the update.
      if (result.success) {
        setMessage(result.message || "Account updated successfully");
        setNewPassword("");
        setNewEmail("");
        setCurrentPassword("");
      } else {
        setError(result.error || "Failed to update account");
      }
    } catch {
      setError("Failed to update account");
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  return (
    <Box
      sx={{ flexGrow: 1, minHeight: "100vh", bgcolor: "background.default" }}
    >
      <AppBar position="static" color="primary" elevation={0}>
        <Toolbar>
          <IconButton
            color="inherit"
            onClick={() => navigate(-1)}
            sx={{ mr: 2 }}
          >
            <ArrowBack />
          </IconButton>
          <LocalHospital sx={{ mr: 1 }} />
          <Typography
            variant="h6"
            component="div"
            sx={{ flexGrow: 1, fontWeight: 600 }}
          >
            Account Settings
          </Typography>
        </Toolbar>
      </AppBar>

      <Container maxWidth="sm" sx={{ mt: 6 }}>
        <Typography
          variant="h4"
          color="text.primary"
          fontWeight={700}
          gutterBottom
          align="center"
        >
          Update Account Info
        </Typography>
        <Typography
          variant="subtitle1"
          color="text.secondary"
          align="center"
          sx={{ mb: 4 }}
        >
          Change your password or email address.
        </Typography>

        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        {message && (
          <Alert severity="success" sx={{ mb: 2 }}>
            {message}
          </Alert>
        )}

        <Card sx={{ borderRadius: 3, p: 2, boxShadow: 3 }}>
          <CardContent>
            <Box component="form" onSubmit={handleSubmit} noValidate>
              <TextField
                fullWidth
                label="Current Password"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                sx={{ mb: 3 }}
              />

              <Typography
                variant="subtitle2"
                color="text.secondary"
                sx={{ mb: 1 }}
              >
                Leave empty if no change:
              </Typography>

              <TextField
                fullWidth
                label="New Password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                helperText="Minimum 6 characters"
                sx={{ mb: 2 }}
              />

              <TextField
                fullWidth
                label="New Email"
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                sx={{ mb: 3 }}
              />

              <Button
                type="submit"
                fullWidth
                variant="contained"
                size="large"
                disabled={loading}
                sx={{ py: 1.5, fontWeight: 600 }}
              >
                {loading ? "Updating..." : "Save Changes"}
              </Button>
            </Box>
          </CardContent>
        </Card>
      </Container>
    </Box>
  );
}
