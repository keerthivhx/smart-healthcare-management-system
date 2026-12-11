from datetime import date
from pathlib import Path
import secrets
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.deps import get_admin_hospital, log_audit, require_roles
from app.core.security import hash_password
from app.database.session import get_db
from app.models import (
    Appointment,
    BedAvailability,
    Department,
    Doctor,
    DoctorDepartment,
    DoctorSchedule,
    Hospital,
    User,
)
from app.schemas.appointment import AppointmentOut
from app.schemas.doctor import DoctorCreateByAdmin, DoctorOut, DoctorUpdate, ScheduleCreate, ScheduleOut
from app.schemas.hospital import (
    BedAvailabilityOut,
    BedUpsertRequest,
    DepartmentCreate,
    DepartmentOut,
    DepartmentUpdate,
    HospitalOut,
    HospitalUpdate,
)
from app.services.notifications import create_notification
from app.services.slot_service import compute_queue_estimate

router = APIRouter(tags=["Hospitals & Hospital Admin"])


def _doctor_to_out(doc: Doctor) -> DoctorOut:
    depts = [
        {"id": link.department.id, "name": link.department.name}
        for link in doc.department_links
        if link.department and link.department.is_active
    ]
    return DoctorOut(
        id=doc.id,
        user_id=doc.user_id,
        full_name=doc.user.full_name,
        email=doc.user.email,
        phone=doc.user.phone,
        hospital_id=doc.hospital_id,
        hospital_name=doc.hospital.name,
        hospital_city=doc.hospital.city,
        profile_picture=doc.profile_picture,
        qualifications=doc.qualifications,
        specialization=doc.specialization,
        experience_years=doc.experience_years,
        registration_number=doc.registration_number,
        consultation_fee=doc.consultation_fee,
        consultation_mode=doc.consultation_mode,
        consultation_info=doc.consultation_info,
        bio=doc.bio,
        is_available=doc.is_available,
        is_active=doc.is_active,
        emergency_unavailable=doc.emergency_unavailable,
        emergency_note=doc.emergency_note,
        departments=depts,
        schedules=[ScheduleOut.model_validate(s) for s in doc.schedules if s.is_active],
    )


# ---------------- Public Verified Hospital Search ----------------

@router.get("/hospitals", response_model=List[HospitalOut])
def list_approved_hospitals(
    q: Optional[str] = Query(None, description="Search by hospital name"),
    city: Optional[str] = Query(None, description="Filter by city/location"),
    department: Optional[str] = Query(None, description="Filter by department or specialization"),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Hospital)
        .options(joinedload(Hospital.departments), joinedload(Hospital.beds))
        .where(Hospital.verification_status == "Approved", Hospital.is_active.is_(True))
        .order_by(Hospital.name.asc())
    )
    hospitals = db.scalars(stmt).unique().all()

    results: List[Hospital] = []
    for h in hospitals:
        if q and q.lower().strip() not in f"{h.name} {h.description or ''}".lower():
            continue
        if city and city.lower().strip() not in f"{h.city} {h.address} {h.state or ''}".lower():
            continue
        if department:
            dept_q = department.lower().strip()
            dept_names = [d.name.lower() for d in h.departments if d.is_active]
            if not any(dept_q in dn for dn in dept_names):
                # Also match active doctor specializations in this hospital
                doc_specs = db.scalars(
                    select(Doctor.specialization).where(Doctor.hospital_id == h.id, Doctor.is_active.is_(True))
                ).all()
                if not any(dept_q in sp.lower() for sp in doc_specs):
                    continue
        results.append(h)
    return results


@router.get("/hospitals/{hospital_id}", response_model=HospitalOut)
def get_approved_hospital(hospital_id: int, db: Session = Depends(get_db)):
    hospital = db.scalar(
        select(Hospital)
        .options(joinedload(Hospital.departments), joinedload(Hospital.beds))
        .where(
            Hospital.id == hospital_id,
            Hospital.verification_status == "Approved",
            Hospital.is_active.is_(True),
        )
    )
    if not hospital:
        raise HTTPException(status_code=404, detail="Approved hospital not found.")
    return hospital


# ---------------- Hospital Administrator Module ----------------

@router.get("/hospital-admin/hospital", response_model=HospitalOut)
def get_my_hospital(
    hospital: Hospital = Depends(get_admin_hospital),
    db: Session = Depends(get_db),
):
    full = db.scalar(
        select(Hospital)
        .options(joinedload(Hospital.departments), joinedload(Hospital.beds))
        .where(Hospital.id == hospital.id)
    )
    return full


@router.put("/hospital-admin/hospital", response_model=HospitalOut)
def update_my_hospital(
    payload: HospitalUpdate,
    hospital: Hospital = Depends(get_admin_hospital),
    current_user: User = Depends(require_roles("hospital_admin")),
    db: Session = Depends(get_db),
):
    for field in ("name", "address", "city", "state", "contact_number", "email", "description", "operating_hours"):
        val = getattr(payload, field)
        if val is not None:
            setattr(hospital, field, val.strip() if isinstance(val, str) else val)

    log_audit(db, current_user.id, "HOSPITAL_UPDATED", "hospital", hospital.id)
    db.commit()
    return get_my_hospital(hospital=hospital, db=db)


@router.post("/hospital-admin/hospital/logo")
async def upload_hospital_logo(
    file: UploadFile = File(...),
    hospital: Hospital = Depends(get_admin_hospital),
    db: Session = Depends(get_db),
):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in {".png", ".jpg", ".jpeg", ".webp"}:
        raise HTTPException(status_code=400, detail="Only PNG, JPG, or WEBP images are allowed.")
    content = await file.read()
    if len(content) > settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds maximum upload size.")

    hosp_dir = settings.upload_path / "hospitals"
    hosp_dir.mkdir(parents=True, exist_ok=True)
    filename = f"hospital_{hospital.id}_{secrets.token_hex(6)}{ext}"
    (hosp_dir / filename).write_bytes(content)
    hospital.logo_url = f"/uploads/hospitals/{filename}"
    db.commit()
    return {"logo_url": hospital.logo_url}


@router.get("/hospital-admin/departments", response_model=List[DepartmentOut])
def list_hospital_departments(
    hospital: Hospital = Depends(get_admin_hospital),
    db: Session = Depends(get_db),
):
    return db.scalars(
        select(Department).where(Department.hospital_id == hospital.id).order_by(Department.name.asc())
    ).all()


@router.post("/hospital-admin/departments", response_model=DepartmentOut, status_code=status.HTTP_201_CREATED)
def create_department(
    payload: DepartmentCreate,
    hospital: Hospital = Depends(get_admin_hospital),
    db: Session = Depends(get_db),
):
    existing = db.scalar(
        select(Department).where(
            Department.hospital_id == hospital.id,
            Department.name == payload.name.strip(),
        )
    )
    if existing:
        raise HTTPException(status_code=400, detail="Department already exists in this hospital.")
    dept = Department(
        hospital_id=hospital.id,
        name=payload.name.strip(),
        description=payload.description,
        head_name=payload.head_name,
        floor_or_wing=payload.floor_or_wing,
    )
    db.add(dept)
    db.commit()
    db.refresh(dept)
    return dept


@router.put("/hospital-admin/departments/{dept_id}", response_model=DepartmentOut)
def update_department(
    dept_id: int,
    payload: DepartmentUpdate,
    hospital: Hospital = Depends(get_admin_hospital),
    db: Session = Depends(get_db),
):
    dept = db.get(Department, dept_id)
    if not dept or dept.hospital_id != hospital.id:
        raise HTTPException(status_code=404, detail="Department not found in your hospital.")
    for field in ("name", "description", "head_name", "floor_or_wing", "is_active"):
        val = getattr(payload, field)
        if val is not None:
            setattr(dept, field, val)
    db.commit()
    db.refresh(dept)
    return dept


@router.delete("/hospital-admin/departments/{dept_id}")
def delete_department(
    dept_id: int,
    hospital: Hospital = Depends(get_admin_hospital),
    db: Session = Depends(get_db),
):
    dept = db.get(Department, dept_id)
    if not dept or dept.hospital_id != hospital.id:
        raise HTTPException(status_code=404, detail="Department not found in your hospital.")
    db.delete(dept)
    db.commit()
    return {"message": "Department removed."}


@router.get("/hospital-admin/beds", response_model=List[BedAvailabilityOut])
def list_hospital_beds(
    hospital: Hospital = Depends(get_admin_hospital),
    db: Session = Depends(get_db),
):
    return db.scalars(
        select(BedAvailability)
        .where(BedAvailability.hospital_id == hospital.id)
        .order_by(BedAvailability.bed_category.asc())
    ).all()


@router.put("/hospital-admin/beds", response_model=BedAvailabilityOut)
def upsert_bed_availability(
    payload: BedUpsertRequest,
    hospital: Hospital = Depends(get_admin_hospital),
    current_user: User = Depends(require_roles("hospital_admin")),
    db: Session = Depends(get_db),
):
    if payload.occupied_beds > payload.total_beds:
        raise HTTPException(status_code=400, detail="Occupied beds cannot exceed total beds.")

    cat = payload.bed_category.strip()
    bed = db.scalar(
        select(BedAvailability).where(
            BedAvailability.hospital_id == hospital.id,
            BedAvailability.bed_category == cat,
        )
    )
    available = payload.total_beds - payload.occupied_beds
    if not bed:
        bed = BedAvailability(
            hospital_id=hospital.id,
            bed_category=cat,
            total_beds=payload.total_beds,
            occupied_beds=payload.occupied_beds,
            available_beds=available,
            updated_by_user_id=current_user.id,
            notes=payload.notes,
        )
        db.add(bed)
    else:
        bed.total_beds = payload.total_beds
        bed.occupied_beds = payload.occupied_beds
        bed.available_beds = available
        bed.updated_by_user_id = current_user.id
        if payload.notes is not None:
            bed.notes = payload.notes

    log_audit(
        db,
        current_user.id,
        "BED_AVAILABILITY_UPDATED",
        "hospital",
        hospital.id,
        f"{cat}: {available}/{payload.total_beds} available",
    )
    db.commit()
    db.refresh(bed)
    return bed


@router.get("/hospital-admin/doctors", response_model=List[DoctorOut])
def list_hospital_doctors(
    hospital: Hospital = Depends(get_admin_hospital),
    db: Session = Depends(get_db),
):
    docs = db.scalars(
        select(Doctor)
        .options(
            joinedload(Doctor.user),
            joinedload(Doctor.hospital),
            joinedload(Doctor.department_links).joinedload(DoctorDepartment.department),
            joinedload(Doctor.schedules),
        )
        .where(Doctor.hospital_id == hospital.id)
        .order_by(Doctor.id.asc())
    ).unique().all()
    return [_doctor_to_out(d) for d in docs]


@router.post("/hospital-admin/doctors", response_model=DoctorOut, status_code=status.HTTP_201_CREATED)
def add_doctor_to_hospital(
    payload: DoctorCreateByAdmin,
    hospital: Hospital = Depends(get_admin_hospital),
    current_user: User = Depends(require_roles("hospital_admin")),
    db: Session = Depends(get_db),
):
    email = payload.email.lower().strip()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=400, detail="A user with this email already exists.")

    doc_user = User(
        full_name=payload.full_name.strip(),
        email=email,
        phone=payload.phone,
        password_hash=hash_password(payload.password),
        role="doctor",
        is_active=True,
        consent_given=True,
    )
    db.add(doc_user)
    db.flush()

    doctor = Doctor(
        user_id=doc_user.id,
        hospital_id=hospital.id,
        qualifications=payload.qualifications.strip(),
        specialization=payload.specialization.strip(),
        experience_years=payload.experience_years,
        registration_number=payload.registration_number,
        consultation_fee=payload.consultation_fee,
        consultation_mode=payload.consultation_mode,
        consultation_info=payload.consultation_info,
        bio=payload.bio,
    )
    db.add(doctor)
    db.flush()

    for dept_id in payload.department_ids:
        dept = db.get(Department, dept_id)
        if dept and dept.hospital_id == hospital.id:
            db.add(DoctorDepartment(doctor_id=doctor.id, department_id=dept.id))

    create_notification(
        db,
        user_id=doc_user.id,
        title="Doctor Account Created",
        message=f"You have been added to {hospital.name} ({doctor.specialization}). Configure your weekly schedule in your dashboard.",
        notification_type="system",
    )
    log_audit(db, current_user.id, "DOCTOR_ADDED", "doctor", doctor.id, doc_user.email)
    db.commit()

    full_doc = db.scalar(
        select(Doctor)
        .options(
            joinedload(Doctor.user),
            joinedload(Doctor.hospital),
            joinedload(Doctor.department_links).joinedload(DoctorDepartment.department),
            joinedload(Doctor.schedules),
        )
        .where(Doctor.id == doctor.id)
    )
    return _doctor_to_out(full_doc)


@router.put("/hospital-admin/doctors/{doctor_id}", response_model=DoctorOut)
def update_hospital_doctor(
    doctor_id: int,
    payload: DoctorUpdate,
    hospital: Hospital = Depends(get_admin_hospital),
    db: Session = Depends(get_db),
):
    doctor = db.get(Doctor, doctor_id)
    if not doctor or doctor.hospital_id != hospital.id:
        raise HTTPException(status_code=404, detail="Doctor not found in your hospital.")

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
        "is_available",
        "is_active",
        "emergency_unavailable",
        "emergency_note",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(doctor, field, val)
    if payload.is_active is not None:
        doctor.user.is_active = payload.is_active

    if payload.department_ids is not None:
        existing_links = db.scalars(select(DoctorDepartment).where(DoctorDepartment.doctor_id == doctor.id)).all()
        for link in existing_links:
            db.delete(link)
        db.flush()
        for dept_id in payload.department_ids:
            dept = db.get(Department, dept_id)
            if dept and dept.hospital_id == hospital.id:
                db.add(DoctorDepartment(doctor_id=doctor.id, department_id=dept.id))

    db.commit()
    full_doc = db.scalar(
        select(Doctor)
        .options(
            joinedload(Doctor.user),
            joinedload(Doctor.hospital),
            joinedload(Doctor.department_links).joinedload(DoctorDepartment.department),
            joinedload(Doctor.schedules),
        )
        .where(Doctor.id == doctor.id)
    )
    return _doctor_to_out(full_doc)


@router.delete("/hospital-admin/doctors/{doctor_id}")
def deactivate_hospital_doctor(
    doctor_id: int,
    hospital: Hospital = Depends(get_admin_hospital),
    db: Session = Depends(get_db),
):
    doctor = db.get(Doctor, doctor_id)
    if not doctor or doctor.hospital_id != hospital.id:
        raise HTTPException(status_code=404, detail="Doctor not found in your hospital.")
    doctor.is_active = False
    doctor.is_available = False
    doctor.user.is_active = False
    db.commit()
    return {"message": "Doctor deactivated."}


@router.post("/hospital-admin/doctors/{doctor_id}/schedules", response_model=ScheduleOut, status_code=status.HTTP_201_CREATED)
def admin_add_doctor_schedule(
    doctor_id: int,
    payload: ScheduleCreate,
    hospital: Hospital = Depends(get_admin_hospital),
    db: Session = Depends(get_db),
):
    doctor = db.get(Doctor, doctor_id)
    if not doctor or doctor.hospital_id != hospital.id:
        raise HTTPException(status_code=404, detail="Doctor not found in your hospital.")
    sched = DoctorSchedule(
        doctor_id=doctor.id,
        day_of_week=payload.day_of_week,
        start_time=payload.start_time,
        end_time=payload.end_time,
        slot_duration_minutes=payload.slot_duration_minutes,
        is_active=payload.is_active,
    )
    db.add(sched)
    db.commit()
    db.refresh(sched)
    return sched


@router.delete("/hospital-admin/doctors/{doctor_id}/schedules/{schedule_id}")
def admin_delete_doctor_schedule(
    doctor_id: int,
    schedule_id: int,
    hospital: Hospital = Depends(get_admin_hospital),
    db: Session = Depends(get_db),
):
    doctor = db.get(Doctor, doctor_id)
    if not doctor or doctor.hospital_id != hospital.id:
        raise HTTPException(status_code=404, detail="Doctor not found in your hospital.")
    sched = db.get(DoctorSchedule, schedule_id)
    if not sched or sched.doctor_id != doctor.id:
        raise HTTPException(status_code=404, detail="Schedule entry not found.")
    db.delete(sched)
    db.commit()
    return {"message": "Schedule window removed."}


@router.get("/hospital-admin/appointments", response_model=List[AppointmentOut])
def list_hospital_appointments(
    doctor_id: Optional[int] = None,
    appointment_date: Optional[date] = None,
    status_filter: Optional[str] = Query(None, alias="status"),
    hospital: Hospital = Depends(get_admin_hospital),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Appointment)
        .options(
            joinedload(Appointment.patient),
            joinedload(Appointment.doctor).joinedload(Doctor.user),
            joinedload(Appointment.hospital),
        )
        .where(Appointment.hospital_id == hospital.id)
    )
    if doctor_id:
        stmt = stmt.where(Appointment.doctor_id == doctor_id)
    if appointment_date:
        stmt = stmt.where(Appointment.appointment_date == appointment_date)
    if status_filter:
        stmt = stmt.where(Appointment.status == status_filter)
    stmt = stmt.order_by(Appointment.appointment_date.desc(), Appointment.slot_start.asc())
    apts = db.scalars(stmt).unique().all()

    return [
        AppointmentOut(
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
        for a in apts
    ]
