package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"strings"
	"encoding/json"
	"fmt"
	"time"
	"nurse-scheduling-system/internal/models"
	"nurse-scheduling-system/internal/utils/testutils"
	"nurse-scheduling-system/internal/handlers"
	"nurse-scheduling-system/internal/services"
	"github.com/gorilla/mux"
	"gorm.io/gorm"
)

func NewTestServer(db *gorm.DB) http.Handler {
	jwtSecret = []byte("test-secret") 
	gormDB = db

	nurseHandler := &handlers.NurseHandler{DB: db}
	requestHandler := &handlers.RequestHandler{DB: db}
	shiftHandler := &handlers.ShiftHandler{DB: db}

	router := mux.NewRouter()

	// Auth routes
	router.HandleFunc("/api/register", registerHandler).Methods("POST")
	router.HandleFunc("/api/login", loginHandler).Methods("POST")
	router.HandleFunc("/api/protected", authMiddleware(protectedHandler)).Methods("GET")

	// Example protected route
	router.HandleFunc("/api/nurses", authMiddleware(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			nurseHandler.CreateNurse(w, r)
			return
		}
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	})).Methods("POST")

	router.HandleFunc("/api/requests", authMiddleware(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			requestHandler.CreateRequest(w, r)
			return
		}
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	})).Methods("POST")

	router.HandleFunc("/api/shifts", authMiddleware(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			shiftHandler.GetShifts(w, r)
			return
		}
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	})).Methods("GET")

	return router
}

func TestFullSchedulingFlow(t *testing.T) {
	db := testutils.SetupTestDB(t)
	app := NewTestServer(db)

	ts := httptest.NewServer(app)
	defer ts.Close()

	client := &http.Client{}

	// REGISTER + LOGIN
	registerBody := `{
		"firstName": "Alice",
		"lastName": "Johnson",
		"email": "alice.johnson@nurse.internal",
		"password": "password123",
		"role": "nurse"
	}`

	resp, err := http.Post(ts.URL+"/api/register", "application/json", strings.NewReader(registerBody))
	if err != nil {
		t.Fatalf("register failed: %v", err)
	}
	defer resp.Body.Close()

	var regResp LoginResponse
	json.NewDecoder(resp.Body).Decode(&regResp)
	token := regResp.Token

	if token == "" {
		t.Fatal("expected token")
	}

	// CREATE NURSE
	nurseBody := `{
		"name": "Alice Johnson",
		"skills": ["skill1"],
		"available": true
	}`

	req, _ := http.NewRequest("POST", ts.URL+"/api/nurses", strings.NewReader(nurseBody))
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")

	resp, err = client.Do(req)
	if err != nil {
		t.Fatalf("create nurse failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}

	// CREATE REQUEST
	requestBody := fmt.Sprintf(`{
		"patient_first_name": "John",
		"patient_last_name": "Doe",
		"required_skills": ["skill1"],
		"shift_date": "%s",
		"duration": 1
	}`, time.Now().UTC().Format(time.RFC3339))

	req, _ = http.NewRequest("POST", ts.URL+"/api/requests", strings.NewReader(requestBody))
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")

	resp, err = client.Do(req)
	if err != nil {
		t.Fatalf("create request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}

	// RUN AUTO SCHEDULER
	shift, err := services.AutoScheduleOne(db)
	if err != nil {
		t.Fatalf("scheduler failed: %v", err)
	}
	if shift == nil {
		t.Fatal("expected a shift to be created")
	}

	// VERIFY DB STATE
	var shifts []models.Shift
	if err := db.Find(&shifts).Error; err != nil {
		t.Fatalf("failed to query shifts: %v", err)
	}

	if len(shifts) != 1 {
		t.Fatalf("expected 1 shift, got %d", len(shifts))
	}

	// verify request updated
	var reqModel models.Request
	db.First(&reqModel, shifts[0].RequestID)

	if reqModel.Status != models.StatusAssigned {
		t.Fatalf("expected request to be ASSIGNED, got %s", reqModel.Status)
	}
}