from datetime import datetime, timedelta, timezone
from pathlib import Path
import secrets
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_current_user, log_audit, require_roles
from app.core.security import create_access_token, hash_password, verify_password
from app.database.session import get_db
from app.models import (
    Doctor,
    Hospital,
    HospitalAdmin,
    HospitalVerification,
    PatientProfile,
    User,
)
from app.schemas.auth import (
    AuthTokenResponse,
    ForgotPasswordRequest,
    HospitalRegisterRequest,
    LoginRequest,
    PatientProfileOut,
    PatientProfileUpdate,
    PatientRegisterRequest,
    ResetPasswordRequest,
    UserSummary,
)
from app.services.notifications import create_notification, send_email_if_configured

router = APIRouter(prefix="/auth", tags=["Authentication & Profiles"])


def _build_user_summary(db: Session, user: User) -> UserSummary:
    hospital_id = None
    doctor_id = None
    if user.role == "hospital_admin":
        ha = db.scalar(select(HospitalAdmin).where(HospitalAdmin.user_id == user.id))
        hospital_id = ha.hospital_id if ha else None
    elif user.role == "doctor":
        doc = db.scalar(select(Doctor).where(Doctor.user_id == user.id))
        doctor_id = doc.id if doc else None
        hospital_id = doc.hospital_id if doc else None

    return UserSummary(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        role=user.role,
        is_active=user.is_active,
        hospital_id=hospital_id,
        doctor_id=doctor_id,
        created_at=user.created_at,
    )


@router.post("/register/patient", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def register_patient(payload: PatientRegisterRequest, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=400, detail="An account with this email already exists.")

    user = User(
        full_name=payload.full_name.strip(),
        email=email,
        phone=payload.phone,
        password_hash=hash_password(payload.password),
        role="patient",
        is_active=True,
        consent_given=payload.consent_given,
    )
    db.add(user)
    db.flush()

    profile = PatientProfile(
        user_id=user.id,
        date_of_birth=payload.date_of_birth,
        age=payload.age,
        gender=payload.gender,
        address=payload.address,
    )
    db.add(profile)
    create_notification(
        db,
        user_id=user.id,
        title="Welcome to Smart Healthcare",
        message="Your patient account is ready. Explore verified hospitals and book appointments easily.",
        notification_type="system",
    )
    log_audit(db, user.id, "PATIENT_REGISTERED", "user", user.id)
    db.commit()
    db.refresh(user)

    token = create_access_token(subject=str(user.id), role=user.role)
    return AuthTokenResponse(access_token=token, user=_build_user_summary(db, user))


@router.post("/register/hospital", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def register_hospital(payload: HospitalRegisterRequest, db: Session = Depends(get_db)):
    admin_email = payload.admin_email.lower().strip()
    if db.scalar(select(User).where(User.email == admin_email)):
        raise HTTPException(status_code=400, detail="Administrator email is already registered.")
    if db.scalar(select(Hospital).where(Hospital.registration_number == payload.registration_number.strip())):
        raise HTTPException(status_code=400, detail="A hospital with this registration number already exists.")

    admin_user = User(
        full_name=payload.admin_full_name.strip(),
        email=admin_email,
        phone=payload.admin_phone,
        password_hash=hash_password(payload.password),
        role="hospital_admin",
        is_active=True,
        consent_given=True,
    )
    db.add(admin_user)
    db.flush()

    hospital = Hospital(
        name=payload.hospital_name.strip(),
        address=payload.address.strip(),
        city=payload.city.strip(),
        state=payload.state,
        contact_number=payload.contact_number.strip(),
        email=payload.hospital_email.lower().strip(),
        description=payload.description,
        operating_hours=payload.operating_hours,
        registration_number=payload.registration_number.strip(),
        verification_status="Pending",
        is_active=True,
    )
    db.add(hospital)
    db.flush()

    db.add(HospitalAdmin(user_id=admin_user.id, hospital_id=hospital.id))
    db.add(
        HospitalVerification(
            hospital_id=hospital.id,
            submitted_by_user_id=admin_user.id,
            status="Pending",
            registration_notes=payload.registration_notes or "Submitted for platform verification.",
        )
    )
    create_notification(
        db,
        user_id=admin_user.id,
        title="Hospital Registration Submitted",
        message=f"{hospital.name} is pending review by the Super Administrator before appearing in public search.",
        notification_type="hospital_verification",
        related_entity_type="hospital",
        related_entity_id=hospital.id,
    )
    log_audit(db, admin_user.id, "HOSPITAL_REGISTERED", "hospital", hospital.id, hospital.name)
    db.commit()
    db.refresh(admin_user)

    token = create_access_token(subject=str(admin_user.id), role=admin_user.role)
    return AuthTokenResponse(access_token=token, user=_build_user_summary(db, admin_user))


@router.post("/login", response_model=AuthTokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    user = db.scalar(select(User).where(User.email == email))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated. Please contact support.",
        )
    if payload.expected_role and user.role != payload.expected_role:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"This account is registered as '{user.role}', not '{payload.expected_role}'.",
        )

    token = create_access_token(subject=str(user.id), role=user.role)
    return AuthTokenResponse(access_token=token, user=_build_user_summary(db, user))


@router.get("/me", response_model=UserSummary)
def get_me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _build_user_summary(db, current_user)


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email.lower().strip()))
    if user:
        token = secrets.token_urlsafe(24)
        user.reset_token = token
        user.reset_token_expires_at = datetime.now(timezone.utc) + timedelta(minutes=30)
        db.commit()
        sent = send_email_if_configured(
            to_email=user.email,
            subject="Smart Healthcare Password Reset",
            body=f"Use this reset token within 30 minutes: {token}",
        )
        return {
            "message": "If an account exists for that email, a password reset instruction has been issued.",
            "email_dispatched": sent,
            "dev_reset_token": token if settings.APP_ENV == "development" and not sent else None,
        }
    return {
        "message": "If an account exists for that email, a password reset instruction has been issued.",
        "email_dispatched": False,
    }


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.reset_token == payload.token))
    if not user or not user.reset_token_expires_at:
        raise HTTPException(status_code=400, detail="Invalid or expired reset token.")
    exp = user.reset_token_expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Reset token has expired.")

    user.password_hash = hash_password(payload.new_password)
    user.reset_token = None
    user.reset_token_expires_at = None
    db.commit()
    return {"message": "Password updated successfully. You may now log in."}


@router.get("/patient/profile", response_model=PatientProfileOut)
def get_patient_profile(
    current_user: User = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    profile = db.scalar(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
    if not profile:
        profile = PatientProfile(user_id=current_user.id)
        db.add(profile)
        db.commit()
        db.refresh(profile)

    return PatientProfileOut(
        user_id=current_user.id,
        full_name=current_user.full_name,
        email=current_user.email,
        phone=current_user.phone,
        date_of_birth=profile.date_of_birth,
        age=profile.age,
        gender=profile.gender,
        address=profile.address,
        profile_picture=profile.profile_picture,
        blood_group=profile.blood_group,
        emergency_contact=profile.emergency_contact,
    )


@router.put("/patient/profile", response_model=PatientProfileOut)
def update_patient_profile(
    payload: PatientProfileUpdate,
    current_user: User = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    profile = db.scalar(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
    if not profile:
        profile = PatientProfile(user_id=current_user.id)
        db.add(profile)

    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        current_user.phone = payload.phone
    for field in ("date_of_birth", "age", "gender", "address", "blood_group", "emergency_contact"):
        val = getattr(payload, field)
        if val is not None:
            setattr(profile, field, val)

    db.commit()
    db.refresh(profile)
    return PatientProfileOut(
        user_id=current_user.id,
        full_name=current_user.full_name,
        email=current_user.email,
        phone=current_user.phone,
        date_of_birth=profile.date_of_birth,
        age=profile.age,
        gender=profile.gender,
        address=profile.address,
        profile_picture=profile.profile_picture,
        blood_group=profile.blood_group,
        emergency_contact=profile.emergency_contact,
    )


@router.post("/patient/profile/avatar")
async def upload_patient_avatar(
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in {".png", ".jpg", ".jpeg", ".webp"}:
        raise HTTPException(status_code=400, detail="Only PNG, JPG, or WEBP images are allowed.")

    content = await file.read()
    if len(content) > settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds maximum upload size.")

    avatar_dir = settings.upload_path / "avatars"
    avatar_dir.mkdir(parents=True, exist_ok=True)
    filename = f"patient_{current_user.id}_{secrets.token_hex(6)}{ext}"
    (avatar_dir / filename).write_bytes(content)

    profile = db.scalar(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
    if not profile:
        profile = PatientProfile(user_id=current_user.id)
        db.add(profile)
    profile.profile_picture = f"/uploads/avatars/{filename}"
    db.commit()
    return {"profile_picture": profile.profile_picture}
