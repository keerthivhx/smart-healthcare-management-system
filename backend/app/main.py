from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api import appointments, auth, chatbot, doctors, hospitals, patient_tools, super_admin
from app.core.config import settings
from app.database.session import Base, engine


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Ensure upload subfolders exist (never expose prescriptions publicly!)
    for sub in ("avatars", "hospitals", "prescriptions"):
        (settings.upload_path / sub).mkdir(parents=True, exist_ok=True)
    # Create tables if not already created via Alembic
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description=(
        "Smart Healthcare — Multi-Hospital Doctor Availability, Appointment & Queue Management System API. "
        "Note: Prescription files are private and served exclusively via authenticated endpoints."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount ONLY public non-sensitive image folders (avatars, hospital logos)
for public_sub in ("avatars", "hospitals"):
    (settings.upload_path / public_sub).mkdir(parents=True, exist_ok=True)

app.mount("/uploads/avatars", StaticFiles(directory=str(settings.upload_path / "avatars")), name="avatars")
app.mount("/uploads/hospitals", StaticFiles(directory=str(settings.upload_path / "hospitals")), name="hospitals")


@app.exception_handler(Exception)
async def safe_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected server error occurred. Please try again."},
    )


@app.get("/")
def root():
    return {
        "app": settings.APP_NAME,
        "status": "running",
        "docs": "/docs",
        "health": "/api/v1/health",
        "frontend_dev_url": "http://localhost:5173",
    }


@app.get("/api/v1/health")
def health_check():
    return {"status": "ok", "app": settings.APP_NAME}


API_PREFIX = "/api/v1"
app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(hospitals.router, prefix=API_PREFIX)
app.include_router(doctors.router, prefix=API_PREFIX)
app.include_router(appointments.router, prefix=API_PREFIX)
app.include_router(super_admin.router, prefix=API_PREFIX)
app.include_router(patient_tools.router, prefix=API_PREFIX)
app.include_router(chatbot.router, prefix=API_PREFIX)
