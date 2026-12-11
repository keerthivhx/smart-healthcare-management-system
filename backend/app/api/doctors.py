from datetime import date
from pathlib import Path
import secrets
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.api.hospitals import _doctor_to_out
from app.core.config import settings
from app.core.deps import get_current_doctor_profile, require_roles
from app.database.session import get_db
from app.models import (
    Appointment,
    Doctor,
    DoctorDepartment,
    DoctorLeave,
    DoctorSchedule,
    Hospital,
    User,
)
from app.schemas.appointment import AppointmentOut
from app.schemas.doctor import (
    DoctorOut,
    DoctorUpdate,
    LeaveCreate,
    LeaveOut,
    ScheduleCreate,
    ScheduleOut,
    SlotOut,
)
from app.services.notifications import create_notification
from app.services.slot_service import compute_queue_estimate, get_doctor_slots_for_date

router = APIRouter(tags=["Doctors & Availability"])


class EmergencyToggleRequest(BaseModel):
    is_available: Optional[bool] = None
    emergency_unavailable: Optional[bool] = None
    emergency_note: Optional[str] = None


# ---------------- Public Doctor Discovery ----------------

@router.get("/doctors", response_model=List[DoctorOut])
def search_doctors(
    q: Optional[str] = Query(None, description="Search by doctor name"),
    specialization: Optional[str] = Query(None, description="Filter by specialization"),
    hospital_id: Optional[int] = Query(None, description="Filter by hospital ID"),
    city: Optional[str] = Query(None, description="Filter by city"),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Doctor)
        .join(Hospital, Hospital.id == Doctor.hospital_id)
        .options(
            joinedload(Doctor.user),
            joinedload(Doctor.hospital),
            joinedload(Doctor.department_links).joinedload(DoctorDepartment.department),
            joinedload(Doctor.schedules),
        )
        .where(
            Doctor.is_active.is_(True),
            Hospital.verification_status == "Approved",
            Hospital.is_active.is_(True),
        )
        .order_by(Doctor.id.asc())
    )
    if hospital_id:
        stmt = stmt.where(Doctor.hospital_id == hospital_id)

    docs = db.scalars(stmt).unique().all()
    filtered = []
    for d in docs:
        if q and q.lower().strip() not in f"{d.user.full_name} {d.specialization} {d.qualifications}".lower():
            continue
        if specialization and specialization.lower().strip() not in d.specialization.lower():
            continue
        if city and city.lower().strip() not in f"{d.hospital.city} {d.hospital.address}".lower():
            continue
        filtered.append(_doctor_to_out(d))
    return filtered


@router.get("/doctors/{doctor_id}", response_model=DoctorOut)
def get_doctor_detail(doctor_id: int, db: Session = Depends(get_db)):
    doc = db.scalar(
        select(Doctor)
        .join(Hospital, Hospital.id == Doctor.hospital_id)
        .options(
            joinedload(Doctor.user),
            joinedload(Doctor.hospital),
            joinedload(Doctor.department_links).joinedload(DoctorDepartment.department),
            joinedload(Doctor.schedules),
        )
        .where(
            Doctor.id == doctor_id,
            Doctor.is_active.is_(True),
            Hospital.verification_status == "Approved",
            Hospital.is_active.is_(True),
        )
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Doctor not found.")
    return _doctor_to_out(doc)


@router.get("/doctors/{doctor_id}/slots", response_model=List[SlotOut])
def list_doctor_slots(
    doctor_id: int,
    target_date: date = Query(..., description="YYYY-MM-DD"),
    db: Session = Depends(get_db),
):
    return get_doctor_slots_for_date(db, doctor_id, target_date)


# ---------------- Doctor Dashboard Module ----------------

@router.get("/doctor/dashboard")
def get_doctor_dashboard(
    doctor: Doctor = Depends(get_current_doctor_profile),
    db: Session = Depends(get_db),
):
    apts = db.scalars(
        select(Appointment)
        .options(
            joinedload(Appointment.patient),
            joinedload(Appointment.doctor).joinedload(Doctor.user),
            joinedload(Appointment.hospital),
        )
        .where(Appointment.doctor_id == doctor.id)
        .order_by(Appointment.appointment_date.asc(), Appointment.slot_start.asc())
    ).unique().all()

    today = date.today()
    today_apts = [a for a in apts if a.appointment_date == today]
    upcoming_apts = [a for a in apts if a.appointment_date >= today and a.status in ("Pending", "Confirmed")]
    completed_count = sum(1 for a in apts if a.status == "Completed")
    cancelled_count = sum(1 for a in apts if a.status == "Cancelled")

    def to_out(a: Appointment) -> AppointmentOut:
        return AppointmentOut(
            id=a.id,
            appointment_uid=a.appointment_uid,
            patient_id=a.patient_id,
            patient_name=a.patient.full_name,
            patient_phone=a.patient.phone,
            doctor_id=a.doctor_id,
            doctor_name=a.doctor.user.full_name,
            doctor_specialization=a.doctor.specialization,
            hospital_id=a.hospital_id,
            hospital_name=a.hospital.name,
            appointment_date=a.appointment_date,
            slot_start=a.slot_start,
            slot_end=a.slot_end,
            status=a.status,
            reason_for_visit=a.reason_for_visit,
            notes=a.notes,
            cancellation_reason=a.cancellation_reason,
            queue_info=compute_queue_estimate(db, a),
            created_at=a.created_at,
            updated_at=a.updated_at,
        )

    return {
        "stats": {
            "total_appointments": len(apts),
            "today_appointments": len(today_apts),
            "upcoming_appointments": len(upcoming_apts),
            "completed_appointments": completed_count,
            "cancelled_appointments": cancelled_count,
            "is_available": doctor.is_available,
            "emergency_unavailable": doctor.emergency_unavailable,
            "emergency_note": doctor.emergency_note,
        },
        "today_list": [to_out(a) for a in today_apts],
        "upcoming_list": [to_out(a) for a in upcoming_apts],
        "all_appointments": [to_out(a) for a in reversed(apts)],
    }


@router.get("/doctor/profile", response_model=DoctorOut)
def get_my_doctor_profile(
    doctor: Doctor = Depends(get_current_doctor_profile),
    db: Session = Depends(get_db),
):
    doc = db.scalar(
        select(Doctor)
        .options(
            joinedload(Doctor.user),
            joinedload(Doctor.hospital),
            joinedload(Doctor.department_links).joinedload(DoctorDepartment.department),
            joinedload(Doctor.schedules),
        )
        .where(Doctor.id == doctor.id)
    )
    return _doctor_to_out(doc)


@router.put("/doctor/profile", response_model=DoctorOut)
def update_my_doctor_profile(
    payload: DoctorUpdate,
    doctor: Doctor = Depends(get_current_doctor_profile),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        doctor.user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        doctor.user.phone = payload.phone
    for field in (
        "qualifications",
        "specialization",
        "experience_years",
        "registration_number",
        "consultation_fee",
        "consultation_mode",
        "consultation_info",
        "bio",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(doctor, field, val)
    db.commit()
    return get_my_doctor_profile(doctor=doctor, db=db)


@router.post("/doctor/profile/avatar")
async def upload_doctor_avatar(
    file: UploadFile = File(...),
    doctor: Doctor = Depends(get_current_doctor_profile),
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
    filename = f"doctor_{doctor.id}_{secrets.token_hex(6)}{ext}"
    (avatar_dir / filename).write_bytes(content)
    doctor.profile_picture = f"/uploads/avatars/{filename}"
    db.commit()
    return {"profile_picture": doctor.profile_picture}


@router.post("/doctor/availability/toggle")
def toggle_doctor_availability(
    payload: EmergencyToggleRequest,
    doctor: Doctor = Depends(get_current_doctor_profile),
    db: Session = Depends(get_db),
):
    prev_emergency = doctor.emergency_unavailable
    if payload.is_available is not None:
        doctor.is_available = payload.is_available
    if payload.emergency_unavailable is not None:
        doctor.emergency_unavailable = payload.emergency_unavailable
        if payload.emergency_unavailable:
            doctor.is_available = False
    if payload.emergency_note is not None:
        doctor.emergency_note = payload.emergency_note

    # Notify patients with active appointments today if emergency unavailability was activated
    if doctor.emergency_unavailable and not prev_emergency:
        today = date.today()
        affected = db.scalars(
            select(Appointment).where(
                Appointment.doctor_id == doctor.id,
                Appointment.appointment_date >= today,
                Appointment.status.in_(["Pending", "Confirmed"]),
            )
        ).all()
        for apt in affected:
            create_notification(
                db,
                user_id=apt.patient_id,
                title="Doctor Schedule Alert (Emergency Unavailability)",
                message=(
                    f"{doctor.user.full_name} reported emergency unavailability "
                    f"({doctor.emergency_note or 'Schedule impacted'}). Please check or reschedule appointment {apt.appointment_uid}."
                ),
                notification_type="schedule_change",
                related_entity_type="appointment",
                related_entity_id=apt.id,
            )

    db.commit()
    return {
        "is_available": doctor.is_available,
        "emergency_unavailable": doctor.emergency_unavailable,
        "emergency_note": doctor.emergency_note,
    }


@router.get("/doctor/schedules", response_model=List[ScheduleOut])
def get_my_schedules(
    doctor: Doctor = Depends(get_current_doctor_profile),
    db: Session = Depends(get_db),
):
    return db.scalars(
        select(DoctorSchedule)
        .where(DoctorSchedule.doctor_id == doctor.id)
        .order_by(DoctorSchedule.day_of_week.asc(), DoctorSchedule.start_time.asc())
    ).all()


@router.post("/doctor/schedules", response_model=ScheduleOut, status_code=status.HTTP_201_CREATED)
def add_my_schedule(
    payload: ScheduleCreate,
    doctor: Doctor = Depends(get_current_doctor_profile),
    db: Session = Depends(get_db),
):
    sched = DoctorSchedule(
        doctor_id=doctor.id,
        day_of_week=payload.day_of_week,
        start_time=payload.start_time,
        end_time=payload.end_time,
        slot_duration_minutes=payload.slot_duration_minutes,
        is_active=payload.is_active,
    )
    db.add(sched)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="This schedule window already exists.")
    db.refresh(sched)
    return sched


@router.delete("/doctor/schedules/{schedule_id}")
def delete_my_schedule(
    schedule_id: int,
    doctor: Doctor = Depends(get_current_doctor_profile),
    db: Session = Depends(get_db),
):
    sched = db.get(DoctorSchedule, schedule_id)
    if not sched or sched.doctor_id != doctor.id:
        raise HTTPException(status_code=404, detail="Schedule entry not found.")
    db.delete(sched)
    db.commit()
    return {"message": "Schedule deleted."}


@router.get("/doctor/leaves", response_model=List[LeaveOut])
def get_my_leaves(
    doctor: Doctor = Depends(get_current_doctor_profile),
    db: Session = Depends(get_db),
):
    return db.scalars(
        select(DoctorLeave)
        .where(DoctorLeave.doctor_id == doctor.id)
        .order_by(DoctorLeave.start_date.desc())
    ).all()


@router.post("/doctor/leaves", response_model=LeaveOut, status_code=status.HTTP_201_CREATED)
def add_my_leave(
    payload: LeaveCreate,
    doctor: Doctor = Depends(get_current_doctor_profile),
    db: Session = Depends(get_db),
):
    leave = DoctorLeave(
        doctor_id=doctor.id,
        start_date=payload.start_date,
        end_date=payload.end_date,
        start_time=payload.start_time,
        end_time=payload.end_time,
        reason_category=payload.reason_category,
        reason=payload.reason,
        is_emergency=payload.is_emergency or payload.reason_category == "Emergency Unavailability",
        status="Active",
    )
    db.add(leave)
    db.flush()

    # Notify patients with active appointments during this leave period
    affected = db.scalars(
        select(Appointment).where(
            Appointment.doctor_id == doctor.id,
            Appointment.appointment_date >= payload.start_date,
            Appointment.appointment_date <= payload.end_date,
            Appointment.status.in_(["Pending", "Confirmed"]),
        )
    ).all()
    for apt in affected:
        if payload.start_time and payload.end_time:
            if not (apt.slot_start < payload.end_time and payload.start_time < apt.slot_end):
                continue
        create_notification(
            db,
            user_id=apt.patient_id,
            title="Doctor Schedule Change Notification",
            message=(
                f"{doctor.user.full_name} marked {payload.reason_category} from {payload.start_date} to {payload.end_date}. "
                f"Please review or reschedule appointment {apt.appointment_uid}."
            ),
            notification_type="schedule_change",
            related_entity_type="appointment",
            related_entity_id=apt.id,
        )

    db.commit()
    db.refresh(leave)
    return leave


@router.delete("/doctor/leaves/{leave_id}")
def cancel_my_leave(
    leave_id: int,
    doctor: Doctor = Depends(get_current_doctor_profile),
    db: Session = Depends(get_db),
):
    leave = db.get(DoctorLeave, leave_id)
    if not leave or leave.doctor_id != doctor.id:
        raise HTTPException(status_code=404, detail="Leave record not found.")
    leave.status = "Cancelled"
    db.commit()
    return {"message": "Leave cancelled."}
