from datetime import date, datetime
from typing import List, Optional
from pydantic import BaseModel, Field


class NotificationOut(BaseModel):
    id: int
    title: str
    message: str
    notification_type: str
    related_entity_type: Optional[str] = None
    related_entity_id: Optional[int] = None
    is_read: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class MedicineItemInput(BaseModel):
    id: Optional[int] = None
    medicine_name: str = Field(..., min_length=1, max_length=200)
    dosage: str = Field(..., min_length=1, max_length=120)
    frequency: Optional[str] = Field(None, max_length=120)
    timing_instructions: Optional[str] = Field(None, max_length=255)
    duration_days: Optional[int] = Field(None, ge=1, le=365)


class PrescriptionConfirmRequest(BaseModel):
    medicines: List[MedicineItemInput] = Field(..., min_length=1)
    create_reminders: bool = True
    default_times: List[str] = Field(default_factory=lambda: ["08:00", "20:00"])
    start_date: Optional[date] = None


class MedicineOut(BaseModel):
    id: int
    prescription_id: int
    medicine_name: str
    dosage: Optional[str] = None
    frequency: Optional[str] = None
    timing_instructions: Optional[str] = None
    duration_days: Optional[int] = None
    is_confirmed: bool

    model_config = {"from_attributes": True}


class PrescriptionOut(BaseModel):
    id: int
    patient_id: int
    original_filename: str
    file_type: str
    extracted_text: Optional[str] = None
    ocr_engine: Optional[str] = None
    review_status: str
    patient_confirmed_at: Optional[datetime] = None
    created_at: datetime
    medicines: List[MedicineOut] = []

    model_config = {"from_attributes": True}


class MedicineReminderCreate(BaseModel):
    medicine_name: str = Field(..., min_length=1, max_length=200)
    confirmed_dosage: str = Field(..., min_length=1, max_length=120)
    reminder_times: str = Field(..., min_length=4, max_length=255)  # comma-separated HH:MM
    instructions: Optional[str] = Field(None, max_length=255)
    start_date: date
    end_date: Optional[date] = None
    patient_confirmed: bool = True


class MedicineReminderOut(BaseModel):
    id: int
    medicine_id: Optional[int] = None
    prescription_id: Optional[int] = None
    medicine_name: str
    confirmed_dosage: str
    reminder_times: str
    instructions: Optional[str] = None
    start_date: date
    end_date: Optional[date] = None
    is_active: bool
    patient_confirmed: bool
    last_taken_at: Optional[datetime] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ChatbotMessageRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    session_id: Optional[str] = Field(None, max_length=64)


class ChatbotMessageResponse(BaseModel):
    session_id: str
    reply: str
    disclaimer: str
    sources: List[dict] = []
    ai_mode: str  # "gemini" or "database_grounded_fallback"
