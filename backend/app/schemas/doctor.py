from datetime import date, time
from typing import List, Literal, Optional
from pydantic import BaseModel, EmailStr, Field, model_validator


class DoctorCreateByAdmin(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    phone: Optional[str] = Field(None, max_length=30)
    password: str = Field(..., min_length=8, max_length=128)
    qualifications: str = Field(..., min_length=2, max_length=255)
    specialization: str = Field(..., min_length=2, max_length=120)
    experience_years: int = Field(0, ge=0, le=80)
    registration_number: Optional[str] = Field(None, max_length=100)
    consultation_fee: Optional[float] = Field(None, ge=0)
    consultation_mode: Literal["In-Person", "Online (Future WebRTC)", "Both"] = "In-Person"
    consultation_info: Optional[str] = None
    bio: Optional[str] = None
    department_ids: List[int] = []


class DoctorUpdate(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=150)
    phone: Optional[str] = Field(None, max_length=30)
    qualifications: Optional[str] = Field(None, min_length=2, max_length=255)
    specialization: Optional[str] = Field(None, min_length=2, max_length=120)
    experience_years: Optional[int] = Field(None, ge=0, le=80)
    registration_number: Optional[str] = Field(None, max_length=100)
    consultation_fee: Optional[float] = Field(None, ge=0)
    consultation_mode: Optional[str] = None
    consultation_info: Optional[str] = None
    bio: Optional[str] = None
    is_available: Optional[bool] = None
    is_active: Optional[bool] = None
    emergency_unavailable: Optional[bool] = None
    emergency_note: Optional[str] = None
    department_ids: Optional[List[int]] = None


class ScheduleCreate(BaseModel):
    day_of_week: int = Field(..., ge=0, le=6)
    start_time: time
    end_time: time
    slot_duration_minutes: int = Field(15, ge=5, le=180)
    is_active: bool = True

    @model_validator(mode="after")
    def validate_times(self):
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time")
        return self


class ScheduleOut(BaseModel):
    id: int
    doctor_id: int
    day_of_week: int
    start_time: time
    end_time: time
    slot_duration_minutes: int
    is_active: bool

    model_config = {"from_attributes": True}


class LeaveCreate(BaseModel):
    start_date: date
    end_date: date
    start_time: Optional[time] = None
    end_time: Optional[time] = None
    reason_category: Literal["Planned Leave", "Emergency Unavailability", "Conference", "Personal"] = "Planned Leave"
    reason: Optional[str] = Field(None, max_length=500)
    is_emergency: bool = False

    @model_validator(mode="after")
    def validate_dates(self):
        if self.end_date < self.start_date:
            raise ValueError("end_date must be on or after start_date")
        if (self.start_time is None) != (self.end_time is None):
            raise ValueError("Provide both start_time and end_time for partial-day leave, or omit both for full-day")
        if self.start_time and self.end_time and self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time")
        return self


class LeaveOut(BaseModel):
    id: int
    doctor_id: int
    start_date: date
    end_date: date
    start_time: Optional[time] = None
    end_time: Optional[time] = None
    reason_category: str
    reason: Optional[str] = None
    is_emergency: bool
    status: str

    model_config = {"from_attributes": True}


class DoctorOut(BaseModel):
    id: int
    user_id: int
    full_name: str
    email: str
    phone: Optional[str] = None
    hospital_id: int
    hospital_name: str
    hospital_city: str
    profile_picture: Optional[str] = None
    qualifications: str
    specialization: str
    experience_years: int
    registration_number: Optional[str] = None
    consultation_fee: Optional[float] = None
    consultation_mode: str
    consultation_info: Optional[str] = None
    bio: Optional[str] = None
    is_available: bool
    is_active: bool
    emergency_unavailable: bool
    emergency_note: Optional[str] = None
    departments: List[dict] = []
    schedules: List[ScheduleOut] = []


class SlotOut(BaseModel):
    slot_start: time
    slot_end: time
    is_available: bool
    unavailable_reason: Optional[str] = None
