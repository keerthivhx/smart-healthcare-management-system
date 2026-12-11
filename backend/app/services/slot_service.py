from datetime import date, datetime, time, timedelta
from typing import List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Appointment,
    AppointmentToken,
    Doctor,
    DoctorLeave,
    DoctorSchedule,
    Hospital,
)
from app.schemas.appointment import QueueEstimateOut
from app.schemas.doctor import SlotOut


def _to_dt(d: date, t: time) -> datetime:
    return datetime.combine(d, t)


def _overlaps(a_start: time, a_end: time, b_start: time, b_end: time) -> bool:
    return a_start < b_end and b_start < a_end


def get_doctor_slots_for_date(db: Session, doctor_id: int, target_date: date) -> List[SlotOut]:
    doctor = db.get(Doctor, doctor_id)
    if not doctor or not doctor.is_active:
        return []
    hospital = db.get(Hospital, doctor.hospital_id)
    if not hospital or not hospital.is_active or hospital.verification_status != "Approved":
        return []

    weekday = target_date.weekday()
    schedules = db.scalars(
        select(DoctorSchedule)
        .where(
            DoctorSchedule.doctor_id == doctor_id,
            DoctorSchedule.day_of_week == weekday,
            DoctorSchedule.is_active.is_(True),
        )
        .order_by(DoctorSchedule.start_time.asc())
    ).all()

    if not schedules:
        return []

    leaves = db.scalars(
        select(DoctorLeave).where(
            DoctorLeave.doctor_id == doctor_id,
            DoctorLeave.status == "Active",
            DoctorLeave.start_date <= target_date,
            DoctorLeave.end_date >= target_date,
        )
    ).all()

    booked_appointments = db.scalars(
        select(Appointment).where(
            Appointment.doctor_id == doctor_id,
            Appointment.appointment_date == target_date,
            Appointment.status != "Cancelled",
        )
    ).all()
    booked_starts = {apt.slot_start for apt in booked_appointments}

    now = datetime.now()
    slots: List[SlotOut] = []

    for sched in schedules:
        cursor = _to_dt(target_date, sched.start_time)
        window_end = _to_dt(target_date, sched.end_time)
        step = timedelta(minutes=sched.slot_duration_minutes)

        while cursor + step <= window_end:
            s_start = cursor.time()
            s_end = (cursor + step).time()
            is_avail = True
            reason: Optional[str] = None

            if doctor.emergency_unavailable or not doctor.is_available:
                is_avail = False
                reason = doctor.emergency_note or "Doctor is currently unavailable"
            else:
                # Check leaves
                for lv in leaves:
                    if lv.start_time is None or lv.end_time is None:
                        is_avail = False
                        reason = f"{lv.reason_category}: {lv.reason}" if lv.reason else lv.reason_category
                        break
                    if _overlaps(s_start, s_end, lv.start_time, lv.end_time):
                        is_avail = False
                        reason = f"{lv.reason_category}: {lv.reason}" if lv.reason else lv.reason_category
                        break

            if is_avail and s_start in booked_starts:
                is_avail = False
                reason = "Already booked"

            if is_avail and target_date == now.date() and s_start <= now.time():
                is_avail = False
                reason = "Past time slot"

            slots.append(
                SlotOut(
                    slot_start=s_start,
                    slot_end=s_end,
                    is_available=is_avail,
                    unavailable_reason=reason,
                )
            )
            cursor += step

    return slots


def compute_queue_estimate(db: Session, appointment: Appointment) -> Optional[QueueEstimateOut]:
    token = db.scalar(
        select(AppointmentToken).where(AppointmentToken.appointment_id == appointment.id)
    )
    if not token:
        return None

    # Count patients ahead in queue for same doctor & date
    ahead_tokens = db.scalars(
        select(AppointmentToken)
        .join(Appointment, Appointment.id == AppointmentToken.appointment_id)
        .where(
            AppointmentToken.doctor_id == appointment.doctor_id,
            AppointmentToken.queue_date == appointment.appointment_date,
            AppointmentToken.token_number < token.token_number,
            AppointmentToken.queue_status.in_(["Waiting", "In Consultation"]),
            Appointment.status != "Cancelled",
        )
    ).all()
    patients_ahead = len(ahead_tokens)

    # Determine slot duration from appointment times or doctor schedule
    slot_duration = int(
        (
            datetime.combine(appointment.appointment_date, appointment.slot_end)
            - datetime.combine(appointment.appointment_date, appointment.slot_start)
        ).total_seconds()
        // 60
    )
    if slot_duration <= 0:
        sched = db.scalar(
            select(DoctorSchedule).where(
                DoctorSchedule.doctor_id == appointment.doctor_id,
                DoctorSchedule.day_of_week == appointment.appointment_date.weekday(),
                DoctorSchedule.is_active.is_(True),
            )
        )
        slot_duration = sched.slot_duration_minutes if sched else 0

    estimated_wait: Optional[int] = None
    if token.queue_status == "Waiting" and slot_duration > 0:
        estimated_wait = patients_ahead * slot_duration
        note = (
            f"Approximate wait estimate (~{estimated_wait} min) based on {patients_ahead} patient(s) "
            f"ahead and {slot_duration}-min configured slots. Actual consultation time may vary."
        )
    elif token.queue_status == "In Consultation":
        estimated_wait = 0
        note = "Currently in consultation."
    elif token.queue_status in ("Completed", "Cancelled", "Skipped"):
        estimated_wait = None
        note = f"Queue status: {token.queue_status}."
    else:
        note = "Approximate wait time unavailable because slot duration data is insufficient."

    return QueueEstimateOut(
        token_number=token.token_number,
        token_code=token.token_code,
        queue_status=token.queue_status,
        patients_ahead=patients_ahead,
        slot_duration_minutes=slot_duration,
        estimated_wait_minutes=estimated_wait,
        estimate_note=note,
    )
