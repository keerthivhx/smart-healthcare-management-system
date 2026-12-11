from datetime import date, datetime, timezone
from pathlib import Path
import secrets
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.deps import get_current_user, require_roles
from app.database.session import get_db
from app.models import Medicine, MedicineReminder, Notification, Prescription, User
from app.schemas.health import (
    MedicineReminderCreate,
    MedicineReminderOut,
    NotificationOut,
    PrescriptionConfirmRequest,
    PrescriptionOut,
)
from app.services.notifications import create_notification
from app.services.ocr_service import extract_text_from_prescription, parse_candidate_medicines

router = APIRouter(tags=["Notifications, Prescriptions & Reminders"])

ALLOWED_PRESCRIPTION_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".pdf", ".bmp", ".tiff"}


# ---------------- Notifications ----------------

@router.get("/notifications", response_model=List[NotificationOut])
def get_my_notifications(
    unread_only: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(Notification).where(Notification.user_id == current_user.id)
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
    stmt = stmt.order_by(Notification.created_at.desc()).limit(50)
    return db.scalars(stmt).all()


@router.patch("/notifications/{notif_id}/read")
def mark_notification_read(
    notif_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = db.get(Notification, notif_id)
    if not notif or notif.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Notification not found.")
    notif.is_read = True
    db.commit()
    return {"id": notif.id, "is_read": True}


@router.post("/notifications/read-all")
def mark_all_notifications_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notifs = db.scalars(
        select(Notification).where(Notification.user_id == current_user.id, Notification.is_read.is_(False))
    ).all()
    for n in notifs:
        n.is_read = True
    db.commit()
    return {"updated": len(notifs)}


# ---------------- Prescriptions & OCR ----------------

@router.post("/prescriptions/upload", response_model=PrescriptionOut, status_code=status.HTTP_201_CREATED)
async def upload_prescription(
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    orig_name = Path(file.filename or "prescription").name
    ext = Path(orig_name).suffix.lower()
    if ext not in ALLOWED_PRESCRIPTION_EXTS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Allowed formats: PNG, JPG, JPEG, WEBP, PDF, BMP, TIFF.",
        )

    content = await file.read()
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=400,
            detail=f"File exceeds {settings.MAX_UPLOAD_SIZE_MB} MB limit.",
        )

    presc_dir = settings.upload_path / "prescriptions" / f"patient_{current_user.id}"
    presc_dir.mkdir(parents=True, exist_ok=True)
    safe_filename = f"{secrets.token_hex(12)}{ext}"
    dest = presc_dir / safe_filename
    dest.write_bytes(content)

    extracted_text, engine_used = extract_text_from_prescription(dest)
    candidates = parse_candidate_medicines(extracted_text)

    prescription = Prescription(
        patient_id=current_user.id,
        file_path=str(dest),
        original_filename=orig_name,
        file_type=file.content_type or ext.lstrip("."),
        extracted_text=extracted_text,
        ocr_engine=engine_used,
        review_status="Pending Review",
    )
    db.add(prescription)
    db.flush()

    for item in candidates:
        db.add(
            Medicine(
                prescription_id=prescription.id,
                patient_id=current_user.id,
                medicine_name=item["medicine_name"],
                dosage=item.get("dosage"),
                frequency=item.get("frequency"),
                timing_instructions=item.get("timing_instructions"),
                duration_days=item.get("duration_days"),
                is_confirmed=False,
            )
        )

    db.commit()
    return db.scalar(
        select(Prescription)
        .options(joinedload(Prescription.medicines))
        .where(Prescription.id == prescription.id)
    )


@router.get("/prescriptions", response_model=List[PrescriptionOut])
def list_my_prescriptions(
    current_user: User = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    return (
        db.scalars(
            select(Prescription)
            .options(joinedload(Prescription.medicines))
            .where(Prescription.patient_id == current_user.id)
            .order_by(Prescription.created_at.desc())
        )
        .unique()
        .all()
    )


@router.get("/prescriptions/{prescription_id}/file")
def download_my_prescription_file(
    prescription_id: int,
    current_user: User = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    presc = db.get(Prescription, prescription_id)
    if not presc or presc.patient_id != current_user.id:
        raise HTTPException(status_code=404, detail="Prescription not found.")
    file_path = Path(presc.file_path)
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Prescription file missing from storage.")
    return FileResponse(path=file_path, filename=presc.original_filename)


@router.post("/prescriptions/{prescription_id}/confirm", response_model=PrescriptionOut)
def confirm_prescription_and_create_reminders(
    prescription_id: int,
    payload: PrescriptionConfirmRequest,
    current_user: User = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    presc = db.scalar(
        select(Prescription)
        .options(joinedload(Prescription.medicines))
        .where(Prescription.id == prescription_id, Prescription.patient_id == current_user.id)
    )
    if not presc:
        raise HTTPException(status_code=404, detail="Prescription not found.")

    # Replace extracted draft medicines with patient-reviewed and confirmed entries
    for old_med in list(presc.medicines):
        db.delete(old_med)
    db.flush()

    start_dt = payload.start_date or date.today()
    times_str = ",".join(t.strip() for t in payload.default_times if t.strip()) or "08:00,20:00"

    for item in payload.medicines:
        med = Medicine(
            prescription_id=presc.id,
            patient_id=current_user.id,
            medicine_name=item.medicine_name.strip(),
            dosage=item.dosage.strip(),
            frequency=item.frequency,
            timing_instructions=item.timing_instructions,
            duration_days=item.duration_days,
            is_confirmed=True,
        )
        db.add(med)
        db.flush()

        if payload.create_reminders:
            from datetime import timedelta

            end_dt = start_dt + timedelta(days=item.duration_days - 1) if item.duration_days else None
            db.add(
                MedicineReminder(
                    medicine_id=med.id,
                    prescription_id=presc.id,
                    patient_id=current_user.id,
                    medicine_name=med.medicine_name,
                    confirmed_dosage=med.dosage or "Confirmed by patient",
                    reminder_times=times_str,
                    instructions=med.timing_instructions or med.frequency,
                    start_date=start_dt,
                    end_date=end_dt,
                    is_active=True,
                    patient_confirmed=True,
                )
            )

    presc.review_status = "Confirmed"
    presc.patient_confirmed_at = datetime.now(timezone.utc)
    if payload.create_reminders:
        create_notification(
            db,
            user_id=current_user.id,
            title="Medicine Reminders Activated",
            message=f"Created {len(payload.medicines)} confirmed medicine reminder(s) from '{presc.original_filename}'.",
            notification_type="medicine_reminder",
            related_entity_type="prescription",
            related_entity_id=presc.id,
        )
    db.commit()
    return db.scalar(
        select(Prescription)
        .options(joinedload(Prescription.medicines))
        .where(Prescription.id == presc.id)
    )


# ---------------- Medicine Reminders ----------------

@router.get("/reminders", response_model=List[MedicineReminderOut])
def list_my_reminders(
    current_user: User = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    return db.scalars(
        select(MedicineReminder)
        .where(MedicineReminder.patient_id == current_user.id)
        .order_by(MedicineReminder.is_active.desc(), MedicineReminder.created_at.desc())
    ).all()


@router.post("/reminders", response_model=MedicineReminderOut, status_code=status.HTTP_201_CREATED)
def create_medicine_reminder(
    payload: MedicineReminderCreate,
    current_user: User = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    if not payload.patient_confirmed:
        raise HTTPException(
            status_code=400,
            detail="You must confirm dosage and timing before activating a medicine reminder.",
        )
    if payload.end_date and payload.end_date < payload.start_date:
        raise HTTPException(status_code=400, detail="end_date cannot be before start_date.")

    reminder = MedicineReminder(
        patient_id=current_user.id,
        medicine_name=payload.medicine_name.strip(),
        confirmed_dosage=payload.confirmed_dosage.strip(),
        reminder_times=payload.reminder_times.strip(),
        instructions=payload.instructions,
        start_date=payload.start_date,
        end_date=payload.end_date,
        is_active=True,
        patient_confirmed=True,
    )
    db.add(reminder)
    db.commit()
    db.refresh(reminder)
    return reminder


class ReminderToggle(BaseModel):
    is_active: Optional[bool] = None
    reminder_times: Optional[str] = None
    instructions: Optional[str] = None


@router.patch("/reminders/{reminder_id}", response_model=MedicineReminderOut)
def update_reminder(
    reminder_id: int,
    payload: ReminderToggle,
    current_user: User = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    rem = db.get(MedicineReminder, reminder_id)
    if not rem or rem.patient_id != current_user.id:
        raise HTTPException(status_code=404, detail="Medicine reminder not found.")
    if payload.is_active is not None:
        rem.is_active = payload.is_active
    if payload.reminder_times is not None:
        rem.reminder_times = payload.reminder_times.strip()
    if payload.instructions is not None:
        rem.instructions = payload.instructions
    db.commit()
    db.refresh(rem)
    return rem


@router.post("/reminders/{reminder_id}/mark-taken", response_model=MedicineReminderOut)
def mark_reminder_taken(
    reminder_id: int,
    current_user: User = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    rem = db.get(MedicineReminder, reminder_id)
    if not rem or rem.patient_id != current_user.id:
        raise HTTPException(status_code=404, detail="Medicine reminder not found.")
    rem.last_taken_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(rem)
    return rem


@router.delete("/reminders/{reminder_id}")
def delete_reminder(
    reminder_id: int,
    current_user: User = Depends(require_roles("patient")),
    db: Session = Depends(get_db),
):
    rem = db.get(MedicineReminder, reminder_id)
    if not rem or rem.patient_id != current_user.id:
        raise HTTPException(status_code=404, detail="Medicine reminder not found.")
    db.delete(rem)
    db.commit()
    return {"message": "Reminder deleted."}
