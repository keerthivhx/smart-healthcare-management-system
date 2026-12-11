# Smart Healthcare — Multi-Hospital Doctor Availability, Appointment & Queue Management System

A full-stack healthcare coordination web application built with **React (Vite + Tailwind CSS)**, **FastAPI**, **SQLAlchemy ORM + Alembic**, **PostgreSQL / SQLite**, **Tesseract/OCR**, and the **Google Gemini API**.

> **Important Medical & Operational Disclaimer:** Smart Healthcare is an appointment coordination and information platform, not an emergency service, diagnostic tool, or prescribing system. Reported bed availability depends on updates from participating hospitals. Queue wait times are approximate estimates based on queue position and configured slot duration.

---

## 1. Project Structure

```text
smart-healthcare/
├── frontend/                  # React + Vite + Tailwind CSS + Recharts + Lucide
│   ├── src/
│   │   ├── components/        # Navbar, Footer, ConfirmDialog, ProtectedRoute, ChatbotWidget
│   │   ├── context/           # AuthContext, ToastContext
│   │   ├── dashboards/        # Patient, Doctor, Hospital Admin, Super Admin dashboards
│   │   ├── layouts/           # DashboardLayout (sidebar + top bar + notifications)
│   │   ├── pages/             # LandingPage, PublicHospitals, PublicDoctors, Login, Register, ForgotPassword
│   │   └── services/          # Axios API client & endpoint modules
│   ├── .env.example
│   └── package.json
├── backend/                   # Python FastAPI REST API + SQLAlchemy + Alembic
│   ├── app/
│   │   ├── api/               # auth, hospitals, doctors, appointments, super_admin, patient_tools, chatbot
│   │   ├── core/              # config, security (bcrypt + JWT), deps (RBAC guards)
│   │   ├── database/          # session, seed/bootstrap CLI
│   │   ├── models/            # 19 relational SQLAlchemy models
│   │   ├── schemas/           # Pydantic v2 validation schemas
│   │   ├── services/          # slot_service, ocr_service, chatbot_service, notifications
│   │   └── main.py
│   ├── migrations/            # Alembic migrations
│   ├── tests/                 # End-to-end pytest integration suite
│   ├── .env.example
│   └── requirements.txt
├── uploads/                   # Local storage (prescriptions are private; never publicly mounted)
├── .gitignore
└── README.md
```

---

## 2. Prerequisites

- **Python 3.11+** (tested on Python 3.14.8)
- **Node.js 18+** and **npm**
- **PostgreSQL 14+** (recommended for production; SQLite fallback is enabled by default for zero-config local development)
- **Optional:** [Tesseract OCR](https://github.com/tesseract-ocr/tesseract) installed on PATH (or set `TESSERACT_CMD` in `backend/.env`), and a Google Gemini API key (`GEMINI_API_KEY`) for LLM-powered grounded chat and vision OCR fallback.

---

## 3. Environment Setup

### Backend (`backend/.env`)

Copy `backend/.env.example` to `backend/.env`:

```bash
cp backend/.env.example backend/.env
```

Key environment variables:
- `SECRET_KEY`: Strong random secret for signing JWT tokens.
- `DATABASE_URL`:
  - PostgreSQL: `postgresql+pg8000://postgres:YOUR_PASSWORD@localhost:5432/smart_healthcare`
  - SQLite (local dev fallback): `sqlite:///./smart_healthcare.db`
- `GEMINI_API_KEY`: Optional Gemini Developer API key (stored **only** on the backend; never expose in frontend). If omitted, the chatbot automatically uses a deterministic database-grounded responder.
- `GEMINI_MODEL`: Defaults to `gemini-3.6-flash`.
- `TESSERACT_CMD`: Optional full path to `tesseract.exe` if not on PATH.

### Frontend (`frontend/.env`)

Copy `frontend/.env.example` to `frontend/.env` if running on a custom API URL (Vite's dev proxy forwards `/api` to `http://127.0.0.1:8000` automatically).

---

## 4. Installation & Database Setup

### Step 1: Backend Setup

```bash
cd smart-healthcare/backend
python -m venv .venv

# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

python -m pip install -r requirements.txt
```

### Step 2: Run Database Migrations

If using PostgreSQL, create the database first (`CREATE DATABASE smart_healthcare;`) and set `DATABASE_URL` in `backend/.env`. Then run:

```bash
python -m alembic upgrade head
```

### Step 3: Create Initial Super Administrator (Production-Safe)

Never hardcode production credentials. Set `SUPER_ADMIN_PASSWORD` in your environment (or enter interactively when prompted) and run:

```bash
python -m app.database.seed --create-super-admin
```

### Step 4: (Optional) Seed Development Demo Data

To populate sample verified hospitals, a pending hospital, departments, doctors, weekly schedules, bed counts, and a sample patient for local demonstration:

```bash
python -m app.database.seed --demo
```

Sample development accounts created by `--demo` (password: `DemoPass@123`):
- **Patient:** `patient@smarthealthcare.example.org`
- **Doctor (Cardiology):** `dr.rajesh@smarthealthcare.example.org`
- **Doctor (Pediatrics):** `dr.meera@smarthealthcare.example.org`
- **Hospital Admin (CityCare):** `hospital.citycare@smarthealthcare.example.org`
- **Hospital Admin (Pending Hospital):** `hospital.sunrise@smarthealthcare.example.org`
- **Super Admin (dev fallback if none created):** `superadmin@smarthealthcare.example.org`

### Step 5: Frontend Setup

```bash
cd ../frontend
npm install
```

---

## 5. Running the Application

Start the FastAPI backend (Terminal 1):

```bash
cd smart-healthcare/backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Start the React Vite frontend (Terminal 2):

```bash
cd smart-healthcare/frontend
npm run dev
```

Access the application:
- **Frontend Web App:** http://localhost:5173
- **Interactive API Docs (Swagger UI):** http://127.0.0.1:8000/docs
- **ReDoc API Reference:** http://127.0.0.1:8000/redoc

---

## 6. Running Automated Tests

The backend test suite (`tests/test_workflows.py`) verifies all 20 core workflows end-to-end (registration, role-based access control, hospital verification visibility, doctor schedules & leaves, double-booking prevention, queue tokens, bed count validation, prescription OCR & confirmed reminders, grounded chatbot, and notifications):

```bash
cd smart-healthcare/backend
.\.venv\Scripts\python.exe -m pytest -v
```

Build check for the React frontend:

```bash
cd smart-healthcare/frontend
npm run build
```

---

## 7. Feature Checklist

- [x] **Landing Page & Public Discovery:** Healthcare-themed homepage, verified-only hospital directory, doctor search, slot availability checker.
- [x] **Authentication & RBAC:** JWT auth, bcrypt hashing, role-scoped dashboards (`patient`, `doctor`, `hospital_admin`, `super_admin`), password reset flow.
- [x] **Hospital Verification Workflow:** Hospital onboarding in `Pending` state, Super Admin `Approved`/`Rejected`/`Suspended` workflow, public visibility gating.
- [x] **Doctor Availability & Leaves:** Weekly recurring schedules, configurable slot duration, planned leave & emergency unavailability with automatic patient notifications.
- [x] **Appointments & Queue Management:** Transactional booking with DB partial-unique-index double-booking prevention, cancellation, rescheduling, sequential tokens (`T-001`), and approximate wait estimates.
- [x] **Bed Availability:** Hospital-admin-managed category counts (`occupied <= total` validation), automatic available count, and last-updated timestamps.
- [x] **Prescription OCR & Medicine Reminders:** Private authenticated upload (PNG/JPG/PDF), OCR extraction, mandatory patient review & dosage confirmation before activating reminders, browser notification support.
- [x] **AI Healthcare Chatbot:** Gemini API integration (`google-genai`) + DB-grounded fallback answering solely from approved hospital & doctor records with medical disclaimer.
