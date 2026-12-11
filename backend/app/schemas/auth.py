from datetime import date, datetime
from typing import Literal, Optional
from pydantic import BaseModel, EmailStr, Field


RoleType = Literal["patient", "doctor", "hospital_admin", "super_admin"]


class PatientRegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    phone: Optional[str] = Field(None, max_length=30)
    password: str = Field(..., min_length=8, max_length=128)
    date_of_birth: Optional[date] = None
    age: Optional[int] = Field(None, ge=0, le=130)
    gender: Optional[str] = Field(None, max_length=30)
    address: Optional[str] = Field(None, max_length=500)
    consent_given: bool = True


class HospitalRegisterRequest(BaseModel):
    # Admin user account
    admin_full_name: str = Field(..., min_length=2, max_length=150)
    admin_email: EmailStr
    admin_phone: Optional[str] = Field(None, max_length=30)
    password: str = Field(..., min_length=8, max_length=128)
    # Hospital profile
    hospital_name: str = Field(..., min_length=3, max_length=200)
    address: str = Field(..., min_length=5, max_length=500)
    city: str = Field(..., min_length=2, max_length=100)
    state: Optional[str] = Field(None, max_length=100)
    contact_number: str = Field(..., min_length=5, max_length=30)
    hospital_email: EmailStr
    description: Optional[str] = None
    operating_hours: Optional[str] = Field(None, max_length=200)
    registration_number: str = Field(..., min_length=3, max_length=100)
    registration_notes: Optional[str] = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str
    expected_role: Optional[RoleType] = None


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(..., min_length=6)
    new_password: str = Field(..., min_length=8, max_length=128)


class UserSummary(BaseModel):
    id: int
    full_name: str
    email: str
    phone: Optional[str] = None
    role: str
    is_active: bool
    hospital_id: Optional[int] = None
    doctor_id: Optional[int] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserSummary


class PatientProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=150)
    phone: Optional[str] = Field(None, max_length=30)
    date_of_birth: Optional[date] = None
    age: Optional[int] = Field(None, ge=0, le=130)
    gender: Optional[str] = Field(None, max_length=30)
    address: Optional[str] = Field(None, max_length=500)
    blood_group: Optional[str] = Field(None, max_length=10)
    emergency_contact: Optional[str] = Field(None, max_length=100)


class PatientProfileOut(BaseModel):
    user_id: int
    full_name: str
    email: str
    phone: Optional[str] = None
    date_of_birth: Optional[date] = None
    age: Optional[int] = None
    gender: Optional[str] = None
    address: Optional[str] = None
    profile_picture: Optional[str] = None
    blood_group: Optional[str] = None
    emergency_contact: Optional[str] = None
