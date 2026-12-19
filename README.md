# Smart Scheduling System for Nurses

A full-stack web application for managing nurse availability, patient requests, shift assignments, and administrative scheduling workflows.

## Project Overview

I independently designed, developed, and implemented this nurse scheduling application as a full-stack software engineering project. I was responsible for the end-to-end implementation across the React frontend, Go backend, database integration, authentication, scheduling workflows, and testing.

The system is designed to help administrators manage nurses and patient requests while giving nurses visibility into their assigned shifts and relevant account information.

## Features

- Secure user registration and authentication
- Role-based access for administrators and nurses
- Separate administrator and nurse dashboards
- Nurse profile and availability management
- Patient request creation and management
- Shift creation, assignment, and tracking
- Automated nurse scheduling based on availability and required skills
- Background processing for scheduling and shift/request lifecycle tasks
- Protected frontend routes and authenticated API endpoints
- Automated tests for frontend and backend functionality

## Technology Stack

### Frontend
- React
- JavaScript (ES6)
- Material UI
- React Router
- Axios
- HTML5 and CSS3
- Jest and React Testing Library

### Backend
- Go (Golang)
- REST API
- GORM
- MySQL
- JWT-based authentication
- Docker and Docker Compose

## Application Architecture

The application uses a React frontend that communicates with a Go REST API. The backend handles authentication, nurse and request management, shift operations, and automated scheduling. GORM provides the database access layer for MySQL.

The backend also runs background scheduling processes to evaluate pending requests, match nurses against availability and required skills, and manage shift and request status transitions.

See [backend architecture diagrams](nurse_scheduling_backend-main/Diagrams.md) for the component, data-flow, scheduler, and deployment diagrams.

## Project Structure

```text
Smart-Scheduling-System-For-Nurses/
├── nurse_scheduling_frontend-main/
│   ├── public/
│   └── src/
│       ├── components/
│       ├── pages/
│       ├── services/
│       ├── tests/
│       └── utils/
├── nurse_scheduling_backend-main/
│   ├── cmd/
│   ├── internal/
│   │   ├── db/
│   │   ├── handlers/
│   │   ├── models/
│   │   ├── services/
│   │   └── utils/
│   ├── Diagrams.md
│   └── README.md
└── README.md
```

## Running the Application

The frontend and backend have their own setup instructions:

- [Frontend setup and scripts](nurse_scheduling_frontend-main/README.md)
- [Backend setup, API examples, and tests](nurse_scheduling_backend-main/README.md)

## Testing

The project includes frontend tests using Jest and React Testing Library, as well as Go unit and integration tests for backend handlers, services, and models. Refer to the frontend and backend READMEs for commands and configuration details.

## Project Ownership

This is an individually developed project. I independently handled the planning, design, implementation, integration, and testing of the full-stack application.

## Author

Olutomiwa Kolawole Taiwo
