from datetime import date, datetime, timezone
import secrets
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user, log_audit, require_roles
from app.database.session import get_db
from app.models import (
    Appointment,
    AppointmentToken,
    Doctor,
    Hospital,
    HospitalAdmin,
    User,
)
from app.schemas.appointment import (
    AppointmentCreate,
    AppointmentOut,
    AppointmentReschedule,
    AppointmentStatusUpdate,
    QueueStatusUpdate,
)
from app.services.notifications import create_notification
from app.services.slot_service import compute_queue_estimate, get_doctor_slots_for_date

router = APIRouter(prefix="/appointments", tags=["Appointments & Queue"])


def _to_appointment_out(db: Session, a: Appointment) -> AppointmentOut:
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


def _load_appointment(db: Session, apt_id: int) -> Appointment:
    apt = db.scalar(
        select(Appointment)
        .options(
            joinedload(Appointment.patient),
            joinedload(Appointment.doctor).joinedload(Doctor.user),
            joinedload(Appointment.hospital),
        )
        .where(Appointment.id == apt_id)
    )
    if not apt:
        raise HTTPException(status_code=404, detail="Appointment not found.")
    return apt


def _authorize_appointment_actor(db: Session, user: User, apt: Appointment) -> None:
    if user.role == "patient" and apt.patient_id == user.id:
        return
    if user.role == "doctor":
        doc = db.scalar(select(Doctor).where(Doctor.user_id == user.id))
        if doc and doc.id == apt.doctor_id:
            return
    if user.role == "hospital_admin":
        ha = db.scalar(select(HospitalAdmin).where(HospitalAdmin.user_id == user.id))
        if ha and ha.hospital_id == apt.hospital_id:
            return
    if user.role == "super_admin":
        return
    raise HTTPException(status_code=403, detail="You do not have permission to access this appointment.")


def _ensure_token_for_appointment(db: Session, apt: Appointment) -> AppointmentToken:
    existing = db.scalar(select(AppointmentToken).where(AppointmentToken.appointment_id == apt.id))
    if existing:
        if existing.queue_status == "Cancelled":
            existing.queue_status = "Waiting"
        return existing

    max_num = db.scalar(
        select(func.max(AppointmentToken.token_number)).where(
            AppointmentToken.doctor_id == apt.doctor_id,
            AppointmentToken.queue_date == apt.appointment_date,
        )
    )
    next_num = (max_num or 0) + 1
    token = AppointmentToken(
        appointment_id=apt.id,
        doctor_id=apt.doctor_id,
        hospital_id=apt.hospital_id,
        queue_date=apt.appointment_date,
        token_number=next_num,
        token_code=f"T-{next_num:03d}",
        queue_status="Waiting",
    )
    db.add(token)
    db.flush()
    return token


@router.post("", response_model=AppointmentOut, status_code=status.HTTP_201_CREATED)
def book_appointment(
    payload: AppointmentCreate,
    current_user: User = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    if payload.appointment_date < date.today():
        raise HTTPException(status_code=400, detail="Cannot book an appointment in the past.")

    hospital = db.get(Hospital, payload.hospital_id)
    if not hospital or not hospital.is_active or hospital.verification_status != "Approved":
        raise HTTPException(status_code=400, detail="Selected hospital is not verified or active.")

    doctor = db.get(Doctor, payload.doctor_id)
    if not doctor or not doctor.is_active or doctor.hospital_id != hospital.id:
        raise HTTPException(status_code=400, detail="Selected doctor does not belong to this hospital or is inactive.")

    # Prevent duplicate patient booking at the same date & time
    dup_patient = db.scalar(
        select(Appointment).where(
            Appointment.patient_id == current_user.id,
            Appointment.appointment_date == payload.appointment_date,
            Appointment.slot_start == payload.slot_start,
            Appointment.status != "Cancelled",
        )
    )
    if dup_patient:
        raise HTTPException(
            status_code=400,
            detail="You already have an active appointment at this date and time.",
        )

    # Validate slot against schedule, leaves, emergency status, and existing bookings
    slots = get_doctor_slots_for_date(db, doctor.id, payload.appointment_date)
    matching = next((s for s in slots if s.slot_start == payload.slot_start), None)
    if not matching:
        raise HTTPException(status_code=400, detail="Selected time slot is outside the doctor's configured schedule.")
    if not matching.is_available:
        raise HTTPException(
            status_code=409,
            detail=f"Selected slot is unavailable: {matching.unavailable_reason or 'Already booked'}.",
        )

    uid = f"APT-{payload.appointment_date.strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}"
    apt = Appointment(
        appointment_uid=uid,
        patient_id=current_user.id,
        doctor_id=doctor.id,
        hospital_id=hospital.id,
        appointment_date=payload.appointment_date,
        slot_start=matching.slot_start,
        slot_end=matching.slot_end,
        status="Pending",
        reason_for_visit=payload.reason_for_visit,
    )
    db.add(apt)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="This time slot was just booked by another patient. Please choose another slot.",
        )

    create_notification(
        db,
        user_id=current_user.id,
        title="Appointment Request Submitted",
        message=(
            f"Appointment {apt.appointment_uid} with {doctor.user.full_name} at {hospital.name} "
            f"on {apt.appointment_date} at {apt.slot_start.strftime('%H:%M')} is Pending confirmation."
        ),
        notification_type="info",
        related_entity_type="appointment",
        related_entity_id=apt.id,
    )
    create_notification(
        db,
        user_id=doctor.user_id,
        title="New Appointment Request",
        message=(
            f"Patient {current_user.full_name} requested slot {apt.slot_start.strftime('%H:%M')} "
            f"on {apt.appointment_date} ({apt.appointment_uid})."
        ),
        notification_type="info",
        related_entity_type="appointment",
        related_entity_id=apt.id,
    )
    log_audit(db, current_user.id, "APPOINTMENT_BOOKED", "appointment", apt.id, apt.appointment_uid)
    db.commit()
    return _to_appointment_out(db, _load_appointment(db, apt.id))


@router.get("/my", response_model=List[AppointmentOut])
def list_my_appointments(
    status_filter: Optional[str] = None,
    current_user: User = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Appointment)
        .options(
            joinedload(Appointment.patient),
            joinedload(Appointment.doctor).joinedload(Doctor.user),
            joinedload(Appointment.hospital),
        )
        .where(Appointment.patient_id == current_user.id)
        .order_by(Appointment.appointment_date.desc(), Appointment.slot_start.desc())
    )
    if status_filter:
        stmt = stmt.where(Appointment.status == status_filter)
    apts = db.scalars(stmt).unique().all()
    return [_to_appointment_out(db, a) for a in apts]


@router.get("/{apt_id}", response_model=AppointmentOut)
def get_appointment_detail(
    apt_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    apt = _load_appointment(db, apt_id)
    _authorize_appointment_actor(db, current_user, apt)
    return _to_appointment_out(db, apt)


@router.post("/{apt_id}/cancel", response_model=AppointmentOut)
def cancel_appointment(
    apt_id: int,
    reason: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    apt = _load_appointment(db, apt_id)
    _authorize_appointment_actor(db, current_user, apt)

    if apt.status in ("Cancelled", "Completed"):
        raise HTTPException(status_code=400, detail=f"Cannot cancel an appointment that is already {apt.status}.")

    apt.status = "Cancelled"
    apt.cancellation_reason = reason or f"Cancelled by {current_user.role}"
    token = db.scalar(select(AppointmentToken).where(AppointmentToken.appointment_id == apt.id))
    if token:
        token.queue_status = "Cancelled"

    create_notification(
        db,
        user_id=apt.patient_id,
        title="Appointment Cancelled",
        message=f"Appointment {apt.appointment_uid} on {apt.appointment_date} at {apt.slot_start.strftime('%H:%M')} has been cancelled.",
        notification_type="appointment_cancelled",
        related_entity_type="appointment",
        related_entity_id=apt.id,
    )
    if current_user.id != apt.doctor.user_id:
        create_notification(
            db,
            user_id=apt.doctor.user_id,
            title="Appointment Cancelled",
            message=f"Appointment {apt.appointment_uid} ({apt.patient.full_name}) on {apt.appointment_date} was cancelled.",
            notification_type="appointment_cancelled",
            related_entity_type="appointment",
            related_entity_id=apt.id,
        )
    log_audit(db, current_user.id, "APPOINTMENT_CANCELLED", "appointment", apt.id, apt.appointment_uid)
    db.commit()
    return _to_appointment_out(db, _load_appointment(db, apt.id))


@router.post("/{apt_id}/reschedule", response_model=AppointmentOut)
def reschedule_appointment(
    apt_id: int,
    payload: AppointmentReschedule,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    apt = _load_appointment(db, apt_id)
    _authorize_appointment_actor(db, current_user, apt)

    if apt.status in ("Cancelled", "Completed"):
        raise HTTPException(status_code=400, detail=f"Cannot reschedule a {apt.status} appointment.")
    if payload.appointment_date < date.today():
        raise HTTPException(status_code=400, detail="Cannot reschedule to a past date.")

    slots = get_doctor_slots_for_date(db, apt.doctor_id, payload.appointment_date)
    matching = next((s for s in slots if s.slot_start == payload.slot_start), None)
    if not matching:
        raise HTTPException(status_code=400, detail="Selected time slot is outside the doctor's schedule.")
    if not matching.is_available:
        raise HTTPException(
            status_code=409,
            detail=f"Selected slot is unavailable: {matching.unavailable_reason or 'Already booked'}.",
        )

    old_date = apt.appointment_date
    apt.appointment_date = payload.appointment_date
    apt.slot_start = matching.slot_start
    apt.slot_end = matching.slot_end
    if payload.reason:
        apt.notes = f"Rescheduled: {payload.reason}"

    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="The newly selected slot is already taken.")

    # If confirmed and date changed, reissue token for new date
    token = db.scalar(select(AppointmentToken).where(AppointmentToken.appointment_id == apt.id))
    if token and old_date != payload.appointment_date:
        db.delete(token)
        db.flush()
        _ensure_token_for_appointment(db, apt)

    create_notification(
        db,
        user_id=apt.patient_id,
        title="Appointment Rescheduled",
        message=(
            f"Appointment {apt.appointment_uid} has been rescheduled to "
            f"{apt.appointment_date} at {apt.slot_start.strftime('%H:%M')}."
        ),
        notification_type="appointment_rescheduled",
        related_entity_type="appointment",
        related_entity_id=apt.id,
    )
    if current_user.id != apt.doctor.user_id:
        create_notification(
            db,
            user_id=apt.doctor.user_id,
            title="Appointment Rescheduled",
            message=f"Appointment {apt.appointment_uid} moved to {apt.appointment_date} at {apt.slot_start.strftime('%H:%M')}.",
            notification_type="appointment_rescheduled",
            related_entity_type="appointment",
            related_entity_id=apt.id,
        )
    log_audit(db, current_user.id, "APPOINTMENT_RESCHEDULED", "appointment", apt.id, apt.appointment_uid)
    db.commit()
    return _to_appointment_out(db, _load_appointment(db, apt.id))


@router.patch("/{apt_id}/status", response_model=AppointmentOut)
def update_appointment_status(
    apt_id: int,
    payload: AppointmentStatusUpdate,
    current_user: User = Depends(require_roles("doctor", "hospital_admin", "super_admin")),
    db: Session = Depends(get_db),
):
    apt = _load_appointment(db, apt_id)
    _authorize_appointment_actor(db, current_user, apt)

    apt.status = payload.status
    if payload.notes is not None:
        apt.notes = payload.notes
    if payload.status == "Cancelled":
        apt.cancellation_reason = payload.cancellation_reason or f"Cancelled by {current_user.role}"
        token = db.scalar(select(AppointmentToken).where(AppointmentToken.appointment_id == apt.id))
        if token:
            token.queue_status = "Cancelled"
        create_notification(
            db,
            user_id=apt.patient_id,
            title="Appointment Cancelled",
            message=f"Your appointment {apt.appointment_uid} was cancelled. {apt.cancellation_reason}",
            notification_type="appointment_cancelled",
            related_entity_type="appointment",
            related_entity_id=apt.id,
        )
    elif payload.status == "Confirmed":
        token = _ensure_token_for_appointment(db, apt)
        create_notification(
            db,
            user_id=apt.patient_id,
            title="Appointment Confirmed",
            message=(
                f"Your appointment {apt.appointment_uid} with {apt.doctor.user.full_name} on "
                f"{apt.appointment_date} at {apt.slot_start.strftime('%H:%M')} is confirmed. Queue Token: {token.token_code}."
            ),
            notification_type="appointment_confirmed",
            related_entity_type="appointment",
            related_entity_id=apt.id,
        )
    elif payload.status == "Completed":
        token = db.scalar(select(AppointmentToken).where(AppointmentToken.appointment_id == apt.id))
        if token:
            token.queue_status = "Completed"
        create_notification(
            db,
            user_id=apt.patient_id,
            title="Appointment Completed",
            message=f"Your consultation {apt.appointment_uid} with {apt.doctor.user.full_name} has been marked completed.",
            notification_type="info",
            related_entity_type="appointment",
            related_entity_id=apt.id,
        )

    log_audit(db, current_user.id, f"APPOINTMENT_{payload.status.upper()}", "appointment", apt.id, apt.appointment_uid)
    db.commit()
    return _to_appointment_out(db, _load_appointment(db, apt.id))


@router.patch("/{apt_id}/queue", response_model=AppointmentOut)
def update_queue_status(
    apt_id: int,
    payload: QueueStatusUpdate,
    current_user: User = Depends(require_roles("doctor", "hospital_admin")),
    db: Session = Depends(get_db),
):
    apt = _load_appointment(db, apt_id)
    _authorize_appointment_actor(db, current_user, apt)

    if apt.status == "Cancelled":
        raise HTTPException(status_code=400, detail="Cannot update queue for a cancelled appointment.")
    if apt.status == "Pending":
        apt.status = "Confirmed"

    token = _ensure_token_for_appointment(db, apt)
    token.queue_status = payload.queue_status
    if payload.queue_status == "Completed":
        apt.status = "Completed"
    elif payload.queue_status == "Cancelled":
        apt.status = "Cancelled"

    db.commit()
    return _to_appointment_out(db, _load_appointment(db, apt.id))
