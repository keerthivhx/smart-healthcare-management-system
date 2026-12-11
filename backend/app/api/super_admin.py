from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core.deps import log_audit, require_roles
from app.database.session import get_db
from app.models import (
    Appointment,
    AuditLog,
    BedAvailability,
    Doctor,
    Hospital,
    HospitalAdmin,
    HospitalVerification,
    User,
)
from app.schemas.hospital import HospitalVerificationAction
from app.services.notifications import create_notification

router = APIRouter(prefix="/super-admin", tags=["Super Administrator"])


@router.get("/analytics")
def get_platform_analytics(
    current_user: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
):
    total_users = db.scalar(select(func.count(User.id))) or 0
    total_patients = db.scalar(select(func.count(User.id)).where(User.role == "patient")) or 0
    total_doctors = db.scalar(select(func.count(Doctor.id))) or 0
    total_hospitals = db.scalar(select(func.count(Hospital.id))) or 0
    total_appointments = db.scalar(select(func.count(Appointment.id))) or 0

    hosp_by_status = dict(
        db.execute(select(Hospital.verification_status, func.count(Hospital.id)).group_by(Hospital.verification_status)).all()
    )
    apt_by_status = dict(
        db.execute(select(Appointment.status, func.count(Appointment.id)).group_by(Appointment.status)).all()
    )

    return {
        "totals": {
            "users": total_users,
            "patients": total_patients,
            "doctors": total_doctors,
            "hospitals": total_hospitals,
            "appointments": total_appointments,
            "pending_verifications": hosp_by_status.get("Pending", 0),
        },
        "hospitals_by_status": [
            {"status": s, "count": hosp_by_status.get(s, 0)}
            for s in ("Approved", "Pending", "Rejected", "Suspended")
        ],
        "appointments_by_status": [
            {"status": s, "count": apt_by_status.get(s, 0)}
            for s in ("Pending", "Confirmed", "Completed", "Cancelled")
        ],
    }


@router.get("/hospitals")
def list_all_hospitals_for_review(
    status_filter: Optional[str] = None,
    current_user: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Hospital)
        .options(
            joinedload(Hospital.verifications),
            joinedload(Hospital.departments),
            joinedload(Hospital.beds),
            joinedload(Hospital.doctors),
        )
        .order_by(Hospital.created_at.desc())
    )
    if status_filter:
        stmt = stmt.where(Hospital.verification_status == status_filter)
    hospitals = db.scalars(stmt).unique().all()

    results = []
    for h in hospitals:
        latest_verif = sorted(h.verifications, key=lambda v: v.created_at, reverse=True)[0] if h.verifications else None
        results.append(
            {
                "id": h.id,
                "name": h.name,
                "address": h.address,
                "city": h.city,
                "state": h.state,
                "contact_number": h.contact_number,
                "email": h.email,
                "description": h.description,
                "operating_hours": h.operating_hours,
                "registration_number": h.registration_number,
                "verification_status": h.verification_status,
                "is_active": h.is_active,
                "doctors_count": len(h.doctors),
                "departments_count": len(h.departments),
                "total_reported_beds": sum(b.total_beds for b in h.beds),
                "available_reported_beds": sum(b.available_beds for b in h.beds),
                "rejection_reason": latest_verif.rejection_reason if latest_verif else None,
                "registration_notes": latest_verif.registration_notes if latest_verif else None,
                "created_at": h.created_at,
            }
        )
    return results


@router.post("/hospitals/{hospital_id}/verify")
def verify_hospital(
    hospital_id: int,
    payload: HospitalVerificationAction,
    current_user: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
):
    hospital = db.get(Hospital, hospital_id)
    if not hospital:
        raise HTTPException(status_code=404, detail="Hospital not found.")
    if payload.status == "Rejected" and not (payload.rejection_reason and payload.rejection_reason.strip()):
        raise HTTPException(status_code=400, detail="Please provide a rejection reason.")

    hospital.verification_status = payload.status
    hospital.is_active = payload.status != "Suspended"

    verif = db.scalar(
        select(HospitalVerification)
        .where(HospitalVerification.hospital_id == hospital.id)
        .order_by(HospitalVerification.created_at.desc())
    )
    if not verif:
        verif = HospitalVerification(hospital_id=hospital.id, status=payload.status)
        db.add(verif)
    verif.status = payload.status
    verif.reviewed_by_user_id = current_user.id
    verif.reviewed_at = datetime.now(timezone.utc)
    verif.rejection_reason = payload.rejection_reason

    admins = db.scalars(select(HospitalAdmin).where(HospitalAdmin.hospital_id == hospital.id)).all()
    for admin in admins:
        reason_suffix = f" Reason: {payload.rejection_reason}" if payload.rejection_reason else ""
        create_notification(
            db,
            user_id=admin.user_id,
            title=f"Hospital Status: {payload.status}",
            message=f"Your hospital '{hospital.name}' verification status was updated to {payload.status}.{reason_suffix}",
            notification_type="hospital_verification",
            related_entity_type="hospital",
            related_entity_id=hospital.id,
        )

    log_audit(
        db,
        current_user.id,
        f"HOSPITAL_{payload.status.upper()}",
        "hospital",
        hospital.id,
        payload.rejection_reason or hospital.name,
    )
    db.commit()
    return {"message": f"Hospital status updated to {payload.status}.", "verification_status": hospital.verification_status}


@router.get("/users")
def list_platform_users(
    role: Optional[str] = None,
    current_user: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
):
    stmt = select(User).order_by(User.created_at.desc())
    if role:
        stmt = stmt.where(User.role == role)
    users = db.scalars(stmt).all()
    return [
        {
            "id": u.id,
            "full_name": u.full_name,
            "email": u.email,
            "phone": u.phone,
            "role": u.role,
            "is_active": u.is_active,
            "created_at": u.created_at,
        }
        for u in users
    ]


@router.patch("/users/{user_id}/toggle-active")
def toggle_user_active(
    user_id: int,
    current_user: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
):
    if user_id == current_user.id:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own super admin account.")
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    user.is_active = not user.is_active
    log_audit(
        db,
        current_user.id,
        "USER_ACTIVATED" if user.is_active else "USER_DEACTIVATED",
        "user",
        user.id,
        user.email,
    )
    db.commit()
    return {"id": user.id, "is_active": user.is_active}


@router.get("/bed-reports")
def monitor_reported_beds(
    current_user: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(BedAvailability, Hospital.name, Hospital.city, Hospital.verification_status)
        .join(Hospital, Hospital.id == BedAvailability.hospital_id)
        .order_by(BedAvailability.updated_at.desc())
    ).all()
    return [
        {
            "id": b.id,
            "hospital_id": b.hospital_id,
            "hospital_name": h_name,
            "city": h_city,
            "verification_status": h_status,
            "bed_category": b.bed_category,
            "total_beds": b.total_beds,
            "occupied_beds": b.occupied_beds,
            "available_beds": b.available_beds,
            "updated_at": b.updated_at,
        }
        for b, h_name, h_city, h_status in rows
    ]


@router.get("/audit-logs")
def get_audit_logs(
    limit: int = 50,
    current_user: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
):
    logs = db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(min(limit, 200))).all()
    return [
        {
            "id": l.id,
            "actor_user_id": l.actor_user_id,
            "action": l.action,
            "entity_type": l.entity_type,
            "entity_id": l.entity_id,
            "details": l.details,
            "created_at": l.created_at,
        }
        for l in logs
    ]
