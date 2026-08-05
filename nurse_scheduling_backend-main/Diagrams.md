# High-level architecture (component/data-flow)

```mermaid
flowchart LR
    %% ---------- Nodes ----------
    FE["React Frontend<br/>(Admin / Nurse / Client Dashboards)"]

    subgraph Backend[Go Backend]
      API["API Server<br/>(mux router)"]
      MW["Middleware<br/>CORS + JWT auth"]

      subgraph APIS[REST APIs]
        AH["Auth APIs<br/>/api/register<br/>/api/login<br/>/api/change-password"]
        NH["Nurse APIs<br/>/api/nurses"]
        RH["Request APIs<br/>/api/requests"]
        SH["Shift APIs<br/>/api/shifts<br/>/api/shifts/today"]
      end

      SVC["Service Layer<br/>AutoScheduleOne<br/>AutoCompleteShifts<br/>AutoCancelExpiredRequests"]
      ORM["GORM"]
    end

    DB[(MySQL)]

    subgraph Workers[Background Workers]
      W1["AutoScheduler<br/>(every 30s)"]
      W2["AutoComplete<br/>(every 10m)"]
      W3["AutoCancel<br/>(every 1h)"]
    end

    %% ---------- Flows ----------
    FE -->|HTTP JSON + JWT| API
    API --> MW
    MW --> AH
    MW --> NH
    MW --> RH
    MW --> SH

    AH --> SVC
    NH --> SVC
    RH --> SVC
    SH --> SVC

    SVC --> ORM --> DB

    W1 --> SVC
    W2 --> SVC
    W3 --> SVC

    %% ---------- Styling ----------
    classDef client fill:#E3F2FD,stroke:#1E88E5,color:#0D47A1,stroke-width:1px;
    classDef backend fill:#E8F5E9,stroke:#43A047,color:#1B5E20,stroke-width:1px;
    classDef api fill:#FFF8E1,stroke:#F9A825,color:#5D4037,stroke-width:1px;
    classDef workers fill:#F3E5F5,stroke:#8E24AA,color:#4A148C,stroke-width:1px;
    classDef db fill:#FBE9E7,stroke:#F4511E,color:#BF360C,stroke-width:1px;

    class FE client;
    class API,MW,SVC,ORM backend;
    class AH,NH,RH,SH api;
    class W1,W2,W3 workers;
    class DB db;
```

## API + scheduler interaction flow

```mermaid
sequenceDiagram
    autonumber
    participant U as Frontend User
    participant A as API Server
    participant M as JWT/Auth Middleware
    participant H as Domain Handlers
    participant D as MySQL
    participant S as Background Schedulers

    rect rgb(235,245,255)
    Note over U,A: 1) Authentication
    U->>A: Login / Register
    A->>D: Create or fetch AuthUser
    D-->>A: User record
    A-->>U: JWT + profile
    end

    rect rgb(236,252,236)
    Note over U,H: 2) Protected API request flow
    U->>A: Call protected endpoint
    A->>M: Validate Bearer token
    M-->>A: Claims (email, role)
    A->>H: Route to handler
    H->>D: CRUD via GORM
    D-->>H: Data/result
    H-->>U: JSON response
    end

    rect rgb(255,245,235)
    Note over S,D: 3) Continuous background automation
    S->>D: Poll pending requests and shifts
    S->>D: AutoScheduler (every 30s)
    S->>D: AutoComplete (every 10m)
    S->>D: AutoCancel (every 1h)
    end
```

## AWS deployment diagram
```mermaid
flowchart TD
    A[🌐 Internet] -->|User Access| B[Frontend EC2]

    B -->|Serves UI| C["Nginx (React App)"]
    C -->|API Requests| D[Backend EC2]

    D --> E[Nginx Reverse Proxy]
    E --> F[Go API Server :8080]
    F --> G[(MySQL DB - Docker)]

    %% Styling
    style B fill:#E3F2FD,stroke:#1E88E5,stroke-width:2px
    style D fill:#FFF3E0,stroke:#FB8C00,stroke-width:2px
    style G fill:#E8F5E9,stroke:#43A047,stroke-width:2px
```