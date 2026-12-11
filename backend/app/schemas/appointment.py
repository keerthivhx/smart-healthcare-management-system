from datetime import date, datetime, time
from typing import Literal, Optional
from pydantic import BaseModel, Field


class AppointmentCreate(BaseModel):
    hospital_id: int
    doctor_id: int
    appointment_date: date
    slot_start: time
    reason_for_visit: Optional[str] = Field(None, max_length=500)


class AppointmentReschedule(BaseModel):
    appointment_date: date
    slot_start: time
    reason: Optional[str] = Field(None, max_length=300)


class AppointmentStatusUpdate(BaseModel):
    status: Literal["Pending", "Confirmed", "Cancelled", "Completed"]
    cancellation_reason: Optional[str] = Field(None, max_length=400)
    notes: Optional[str] = Field(None, max_length=500)


class QueueStatusUpdate(BaseModel):
    queue_status: Literal["Waiting", "In Consultation", "Completed", "Skipped", "Cancelled"]


class QueueEstimateOut(BaseModel):
    token_number: int
    token_code: str
    queue_status: str
    patients_ahead: int
    slot_duration_minutes: int
    estimated_wait_minutes: Optional[int] = None
    estimate_note: str


class AppointmentOut(BaseModel):
    id: int
    appointment_uid: str
    patient_id: int
    patient_name: str
    patient_phone: Optional[str] = None
    doctor_id: int
    doctor_name: str
    doctor_specialization: str
    hospital_id: int
    hospital_name: str
    appointment_date: date
    slot_start: time
    slot_end: time
    status: str
    reason_for_visit: Optional[str] = None
    notes: Optional[str] = None
    cancellation_reason: Optional[str] = None
    queue_info: Optional[QueueEstimateOut] = None
    created_at: datetime
    updated_at: datetime
