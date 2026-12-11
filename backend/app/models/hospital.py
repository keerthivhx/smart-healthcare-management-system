from datetime import datetime
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base
from app.models.user import utcnow


class Hospital(Base):
    __tablename__ = "hospitals"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(200), index=True, nullable=False)
    address: Mapped[str] = mapped_column(Text, nullable=False)
    city: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    state: Mapped[str | None] = mapped_column(String(100), nullable=True)
    contact_number: Mapped[str] = mapped_column(String(30), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    logo_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    operating_hours: Mapped[str | None] = mapped_column(String(200), nullable=True)
    registration_number: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    verification_status: Mapped[str] = mapped_column(String(30), default="Pending", index=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    verifications: Mapped[list["HospitalVerification"]] = relationship(
        "HospitalVerification", back_populates="hospital", cascade="all, delete-orphan"
    )
    admins: Mapped[list["HospitalAdmin"]] = relationship(
        "HospitalAdmin", back_populates="hospital", cascade="all, delete-orphan"
    )
    departments: Mapped[list["Department"]] = relationship(
        "Department", back_populates="hospital", cascade="all, delete-orphan"
    )
    doctors: Mapped[list["Doctor"]] = relationship(
        "Doctor", back_populates="hospital", cascade="all, delete-orphan"
    )
    beds: Mapped[list["BedAvailability"]] = relationship(
        "BedAvailability", back_populates="hospital", cascade="all, delete-orphan"
    )


class HospitalVerification(Base):
    __tablename__ = "hospital_verifications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    hospital_id: Mapped[int] = mapped_column(ForeignKey("hospitals.id", ondelete="CASCADE"), index=True, nullable=False)
    submitted_by_user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="Pending", nullable=False)
    supporting_document_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    registration_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    hospital: Mapped["Hospital"] = relationship("Hospital", back_populates="verifications")


class HospitalAdmin(Base):
    __tablename__ = "hospital_admins"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    hospital_id: Mapped[int] = mapped_column(ForeignKey("hospitals.id", ondelete="CASCADE"), index=True, nullable=False)
    designation: Mapped[str] = mapped_column(String(100), default="Hospital Administrator", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user: Mapped["User"] = relationship("User", back_populates="hospital_admin_profile")
    hospital: Mapped["Hospital"] = relationship("Hospital", back_populates="admins")


class Department(Base):
    __tablename__ = "departments"
    __table_args__ = (UniqueConstraint("hospital_id", "name", name="uq_hospital_department_name"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    hospital_id: Mapped[int] = mapped_column(ForeignKey("hospitals.id", ondelete="CASCADE"), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    head_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    floor_or_wing: Mapped[str | None] = mapped_column(String(100), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    hospital: Mapped["Hospital"] = relationship("Hospital", back_populates="departments")
    doctor_links: Mapped[list["DoctorDepartment"]] = relationship(
        "DoctorDepartment", back_populates="department", cascade="all, delete-orphan"
    )


class BedAvailability(Base):
    __tablename__ = "bed_availability"
    __table_args__ = (
        UniqueConstraint("hospital_id", "bed_category", name="uq_hospital_bed_category"),
        CheckConstraint("total_beds >= 0", name="ck_bed_total_nonneg"),
        CheckConstraint("occupied_beds >= 0", name="ck_bed_occupied_nonneg"),
        CheckConstraint("occupied_beds <= total_beds", name="ck_bed_occupied_le_total"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    hospital_id: Mapped[int] = mapped_column(ForeignKey("hospitals.id", ondelete="CASCADE"), index=True, nullable=False)
    bed_category: Mapped[str] = mapped_column(String(80), nullable=False)
    total_beds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    occupied_beds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    available_beds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    updated_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    hospital: Mapped["Hospital"] = relationship("Hospital", back_populates="beds")
