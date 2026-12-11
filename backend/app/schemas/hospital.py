from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, EmailStr, Field, model_validator


class DepartmentCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    description: Optional[str] = None
    head_name: Optional[str] = Field(None, max_length=150)
    floor_or_wing: Optional[str] = Field(None, max_length=100)


class DepartmentUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=120)
    description: Optional[str] = None
    head_name: Optional[str] = Field(None, max_length=150)
    floor_or_wing: Optional[str] = Field(None, max_length=100)
    is_active: Optional[bool] = None


class DepartmentOut(BaseModel):
    id: int
    hospital_id: int
    name: str
    description: Optional[str] = None
    head_name: Optional[str] = None
    floor_or_wing: Optional[str] = None
    is_active: bool

    model_config = {"from_attributes": True}


class BedUpsertRequest(BaseModel):
    bed_category: str = Field(..., min_length=2, max_length=80)
    total_beds: int = Field(..., ge=0, le=10000)
    occupied_beds: int = Field(..., ge=0, le=10000)
    notes: Optional[str] = Field(None, max_length=300)

    @model_validator(mode="after")
    def check_occupied_le_total(self):
        if self.occupied_beds > self.total_beds:
            raise ValueError("occupied_beds cannot exceed total_beds")
        return self


class BedAvailabilityOut(BaseModel):
    id: int
    hospital_id: int
    bed_category: str
    total_beds: int
    occupied_beds: int
    available_beds: int
    notes: Optional[str] = None
    updated_at: datetime

    model_config = {"from_attributes": True}


class HospitalUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=3, max_length=200)
    address: Optional[str] = Field(None, min_length=5, max_length=500)
    city: Optional[str] = Field(None, min_length=2, max_length=100)
    state: Optional[str] = Field(None, max_length=100)
    contact_number: Optional[str] = Field(None, min_length=5, max_length=30)
    email: Optional[EmailStr] = None
    description: Optional[str] = None
    operating_hours: Optional[str] = Field(None, max_length=200)


class HospitalOut(BaseModel):
    id: int
    name: str
    address: str
    city: str
    state: Optional[str] = None
    contact_number: str
    email: str
    description: Optional[str] = None
    logo_url: Optional[str] = None
    operating_hours: Optional[str] = None
    registration_number: str
    verification_status: str
    is_active: bool
    created_at: datetime
    updated_at: datetime
    departments: List[DepartmentOut] = []
    beds: List[BedAvailabilityOut] = []

    model_config = {"from_attributes": True}


class HospitalVerificationAction(BaseModel):
    status: Literal["Approved", "Rejected", "Suspended"]
    rejection_reason: Optional[str] = Field(None, max_length=500)
