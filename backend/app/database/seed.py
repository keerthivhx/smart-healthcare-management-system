"""
CLI bootstrap & development sample data script.

Usage:
  1) Create the first Super Administrator account securely (reads SUPER_ADMIN_PASSWORD
     from env or prompts interactively; never hardcodes production passwords):
       python -m app.database.seed --create-super-admin

  2) Seed sample development data (hospitals, departments, doctors, schedules, beds,
     sample patient, appointments) for local demo & testing:
       python -m app.database.seed --demo
"""

import argparse
from datetime import date, time, timedelta
import getpass
import os
import sys

from sqlalchemy import select

from app.core.config import settings
from app.core.security import hash_password
from app.database.session import Base, SessionLocal, engine
from app.models import (
    Appointment,
    AppointmentToken,
    AuditLog,
    BedAvailability,
    Department,
    Doctor,
    DoctorDepartment,
    DoctorSchedule,
    Hospital,
    HospitalAdmin,
    HospitalVerification,
    Notification,
    PatientProfile,
    User,
)


def create_super_admin(email: str, full_name: str, password: str | None = None) -> User:
    db = SessionLocal()
    try:
        existing = db.scalar(select(User).where(User.email == email.lower().strip()))
        if existing:
            print(f"[seed] Super admin already exists: {existing.email}")
            return existing

        pwd = password or settings.SUPER_ADMIN_PASSWORD or os.environ.get("SUPER_ADMIN_PASSWORD", "")
        if not pwd:
            if sys.stdin.isatty():
                pwd = getpass.getpass(f"Enter password for Super Admin ({email}): ")
            else:
                raise RuntimeError(
                    "SUPER_ADMIN_PASSWORD is not set. Set SUPER_ADMIN_PASSWORD in environment or pass --password."
                )

        user = User(
            full_name=full_name,
            email=email.lower().strip(),
            phone="+91-9000000001",
            password_hash=hash_password(pwd),
            role="super_admin",
            is_active=True,
            consent_given=True,
        )
        db.add(user)
        db.flush()
        db.add(
            AuditLog(
                actor_user_id=user.id,
                action="SUPER_ADMIN_CREATED",
                entity_type="user",
                entity_id=user.id,
                details=f"Initial super admin bootstrapped for {user.email}",
            )
        )
        db.commit()
        db.refresh(user)
        print(f"[seed] Created Super Admin: {user.email}")
        return user
    finally:
        db.close()


def seed_demo_data(dev_password: str = "DemoPass@123") -> None:
    """Populate development/demo data if database has no hospitals yet."""
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if db.scalar(select(Hospital.id).limit(1)) is not None:
            print("[seed] Demo data already present; skipping.")
            return

        # Ensure a development super admin exists if none exists
        super_admin = db.scalar(select(User).where(User.role == "super_admin").limit(1))
        if not super_admin:
            pwd = settings.SUPER_ADMIN_PASSWORD or dev_password
            super_admin = User(
                full_name=settings.SUPER_ADMIN_NAME,
                email=settings.SUPER_ADMIN_EMAIL.lower(),
                phone="+91-9000000001",
                password_hash=hash_password(pwd),
                role="super_admin",
                is_active=True,
                consent_given=True,
            )
            db.add(super_admin)
            db.flush()

        hospitals_spec = [
            {
                "name": "CityCare Multispeciality Hospital",
                "address": "42 MG Road, Indiranagar",
                "city": "Bengaluru",
                "state": "Karnataka",
                "contact_number": "+91-80-41122334",
                "email": "admin@citycare.example.org",
                "description": "NABH-style demonstration tertiary care center with cardiology, orthopedics, pediatrics, and 24x7 emergency care.",
                "operating_hours": "Mon-Sun: 24 Hours (OPD 08:00 - 20:00)",
                "registration_number": "REG-BLR-2026-001",
                "status": "Approved",
                "admin_name": "Anita Sharma",
                "admin_email": "hospital.citycare@smarthealthcare.example.org",
                "departments": [
                    ("Cardiology", "Heart and vascular care", "Dr. Rajesh Menon", "Block A, 2nd Floor"),
                    ("Orthopedics", "Bone, joint and sports injuries", "Dr. Kavitha Rao", "Block B, 1st Floor"),
                    ("General Medicine", "Primary internal medicine", "Dr. Vikram Nair", "Block A, Ground Floor"),
                ],
                "beds": [
                    ("General Ward", 80, 52),
                    ("ICU", 20, 14),
                    ("Emergency", 15, 7),
                    ("Private Room", 25, 16),
                ],
                "doctors": [
                    {
                        "name": "Dr. Rajesh Menon",
                        "email": "dr.rajesh@smarthealthcare.example.org",
                        "specialization": "Cardiology",
                        "qualifications": "MBBS, MD, DM (Cardiology)",
                        "experience": 14,
                        "reg": "KMC-45821",
                        "fee": 800.0,
                        "mode": "Both",
                        "dept": "Cardiology",
                        "bio": "Senior interventional cardiologist specializing in preventive cardiology and heart failure management.",
                    },
                    {
                        "name": "Dr. Kavitha Rao",
                        "email": "dr.kavitha@smarthealthcare.example.org",
                        "specialization": "Orthopedics",
                        "qualifications": "MBBS, MS (Orthopedics)",
                        "experience": 10,
                        "reg": "KMC-51209",
                        "fee": 650.0,
                        "mode": "In-Person",
                        "dept": "Orthopedics",
                        "bio": "Joint replacement and arthroscopy specialist focusing on minimally invasive orthopedic recovery.",
                    },
                ],
            },
            {
                "name": "GreenValley Medical Institute",
                "address": "18 Outer Ring Road, Yelahanka",
                "city": "Bengaluru",
                "state": "Karnataka",
                "contact_number": "+91-80-28567788",
                "email": "contact@greenvalley.example.org",
                "description": "Community-focused multi-specialty hospital offering pediatrics, dermatology, neurology, and diagnostics.",
                "operating_hours": "Mon-Sat: 07:30 - 21:00",
                "registration_number": "REG-BLR-2026-002",
                "status": "Approved",
                "admin_name": "Suresh Hegde",
                "admin_email": "hospital.greenvalley@smarthealthcare.example.org",
                "departments": [
                    ("Pediatrics", "Child and adolescent care", "Dr. Meera Iyer", "Wing C, 1st Floor"),
                    ("Dermatology", "Skin, hair and clinical dermatology", "Dr. Arjun Verma", "Wing A, 2nd Floor"),
                    ("Neurology", "Brain and nervous system care", "Dr. Meera Iyer", "Wing B, 3rd Floor"),
                ],
                "beds": [
                    ("General Ward", 60, 34),
                    ("ICU", 12, 8),
                    ("Pediatric", 18, 9),
                ],
                "doctors": [
                    {
                        "name": "Dr. Meera Iyer",
                        "email": "dr.meera@smarthealthcare.example.org",
                        "specialization": "Pediatrics",
                        "qualifications": "MBBS, MD (Pediatrics)",
                        "experience": 11,
                        "reg": "KMC-49812",
                        "fee": 550.0,
                        "mode": "Both",
                        "dept": "Pediatrics",
                        "bio": "Pediatrician dedicated to childhood immunization, nutrition, and developmental wellness.",
                    },
                    {
                        "name": "Dr. Arjun Verma",
                        "email": "dr.arjun@smarthealthcare.example.org",
                        "specialization": "Dermatology",
                        "qualifications": "MBBS, MD (DVL)",
                        "experience": 8,
                        "reg": "KMC-60341",
                        "fee": 600.0,
                        "mode": "In-Person",
                        "dept": "Dermatology",
                        "bio": "Clinical dermatologist managing chronic skin allergies, eczema, and pediatric dermatology.",
                    },
                ],
            },
            {
                "name": "Sunrise Hope Hospital",
                "address": "104 Anna Salai, Teynampet",
                "city": "Chennai",
                "state": "Tamil Nadu",
                "contact_number": "+91-44-24351100",
                "email": "desk@sunrisehope.example.org",
                "description": "Regional healthcare facility currently awaiting platform verification review.",
                "operating_hours": "Mon-Sun: 08:00 - 22:00",
                "registration_number": "REG-CHN-2026-009",
                "status": "Pending",
                "admin_name": "Karthik Subramanian",
                "admin_email": "hospital.sunrise@smarthealthcare.example.org",
                "departments": [
                    ("General Medicine", "Outpatient general medicine", "Dr. Priya S", "Main Block"),
                ],
                "beds": [
                    ("General Ward", 40, 20),
                ],
                "doctors": [],
            },
        ]

        created_doctors = []
        created_hospitals = []

        for h_spec in hospitals_spec:
            hospital = Hospital(
                name=h_spec["name"],
                address=h_spec["address"],
                city=h_spec["city"],
                state=h_spec["state"],
                contact_number=h_spec["contact_number"],
                email=h_spec["email"],
                description=h_spec["description"],
                operating_hours=h_spec["operating_hours"],
                registration_number=h_spec["registration_number"],
                verification_status=h_spec["status"],
                is_active=True,
            )
            db.add(hospital)
            db.flush()
            created_hospitals.append(hospital)

            admin_user = User(
                full_name=h_spec["admin_name"],
                email=h_spec["admin_email"],
                phone=h_spec["contact_number"],
                password_hash=hash_password(dev_password),
                role="hospital_admin",
                is_active=True,
                consent_given=True,
            )
            db.add(admin_user)
            db.flush()

            db.add(HospitalAdmin(user_id=admin_user.id, hospital_id=hospital.id))
            db.add(
                HospitalVerification(
                    hospital_id=hospital.id,
                    submitted_by_user_id=admin_user.id,
                    reviewed_by_user_id=super_admin.id if h_spec["status"] != "Pending" else None,
                    status=h_spec["status"],
                    registration_notes="Submitted hospital registration & facility profile for platform verification.",
                )
            )

            dept_map = {}
            for d_name, d_desc, d_head, d_floor in h_spec["departments"]:
                dept = Department(
                    hospital_id=hospital.id,
                    name=d_name,
                    description=d_desc,
                    head_name=d_head,
                    floor_or_wing=d_floor,
                )
                db.add(dept)
                db.flush()
                dept_map[d_name] = dept

            for cat, total, occ in h_spec["beds"]:
                db.add(
                    BedAvailability(
                        hospital_id=hospital.id,
                        bed_category=cat,
                        total_beds=total,
                        occupied_beds=occ,
                        available_beds=total - occ,
                        updated_by_user_id=admin_user.id,
                        notes="Reported by hospital administrator",
                    )
                )

            for doc_spec in h_spec["doctors"]:
                doc_user = User(
                    full_name=doc_spec["name"],
                    email=doc_spec["email"],
                    phone="+91-9845000010",
                    password_hash=hash_password(dev_password),
                    role="doctor",
                    is_active=True,
                    consent_given=True,
                )
                db.add(doc_user)
                db.flush()

                doctor = Doctor(
                    user_id=doc_user.id,
                    hospital_id=hospital.id,
                    qualifications=doc_spec["qualifications"],
                    specialization=doc_spec["specialization"],
                    experience_years=doc_spec["experience"],
                    registration_number=doc_spec["reg"],
                    consultation_fee=doc_spec["fee"],
                    consultation_mode=doc_spec["mode"],
                    consultation_info="Please arrive 10 minutes prior to your scheduled slot.",
                    bio=doc_spec["bio"],
                    is_available=True,
                    is_active=True,
                )
                db.add(doctor)
                db.flush()
                created_doctors.append(doctor)

                if doc_spec["dept"] in dept_map:
                    db.add(
                        DoctorDepartment(
                            doctor_id=doctor.id,
                            department_id=dept_map[doc_spec["dept"]].id,
                        )
                    )

                # Mon-Sat morning & afternoon schedules (day_of_week 0..5)
                for dow in range(6):
                    db.add(
                        DoctorSchedule(
                            doctor_id=doctor.id,
                            day_of_week=dow,
                            start_time=time(9, 0),
                            end_time=time(13, 0),
                            slot_duration_minutes=20,
                            is_active=True,
                        )
                    )
                    if dow < 5:
                        db.add(
                            DoctorSchedule(
                                doctor_id=doctor.id,
                                day_of_week=dow,
                                start_time=time(14, 30),
                                end_time=time(17, 30),
                                slot_duration_minutes=20,
                                is_active=True,
                            )
                        )

        # Sample Patient
        patient = User(
            full_name="Aarav Kumar",
            email="patient@smarthealthcare.example.org",
            phone="+91-9876543210",
            password_hash=hash_password(dev_password),
            role="patient",
            is_active=True,
            consent_given=True,
        )
        db.add(patient)
        db.flush()
        db.add(
            PatientProfile(
                user_id=patient.id,
                date_of_birth=date(1998, 5, 14),
                age=28,
                gender="Male",
                address="12th Main, HAL 2nd Stage, Bengaluru",
                blood_group="O+",
            )
        )

        # Sample confirmed upcoming appointment with token
        if created_doctors:
            target_date = date.today() + timedelta(days=1)
            # Ensure target_date is not Sunday (day 6)
            if target_date.weekday() == 6:
                target_date += timedelta(days=1)
            first_doc = created_doctors[0]
            apt = Appointment(
                appointment_uid=f"APT-{target_date.strftime('%Y%m%d')}-DEMO1",
                patient_id=patient.id,
                doctor_id=first_doc.id,
                hospital_id=first_doc.hospital_id,
                appointment_date=target_date,
                slot_start=time(9, 20),
                slot_end=time(9, 40),
                status="Confirmed",
                reason_for_visit="Routine cardiac checkup and ECG review",
            )
            db.add(apt)
            db.flush()
            db.add(
                AppointmentToken(
                    appointment_id=apt.id,
                    doctor_id=first_doc.id,
                    hospital_id=first_doc.hospital_id,
                    queue_date=target_date,
                    token_number=1,
                    token_code="T-001",
                    queue_status="Waiting",
                )
            )
            db.add(
                Notification(
                    user_id=patient.id,
                    title="Appointment Confirmed",
                    message=f"Your appointment {apt.appointment_uid} with {first_doc.user.full_name} on {target_date} at 09:20 is confirmed. Token: T-001.",
                    notification_type="appointment_confirmed",
                    related_entity_type="appointment",
                    related_entity_id=apt.id,
                )
            )

        db.commit()
        print("[seed] Development demo data seeded successfully.")
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Smart Healthcare DB Bootstrap & Seed Utility")
    parser.add_argument("--create-super-admin", action="store_true", help="Create initial super admin user")
    parser.add_argument("--email", default=settings.SUPER_ADMIN_EMAIL, help="Super admin email")
    parser.add_argument("--name", default=settings.SUPER_ADMIN_NAME, help="Super admin full name")
    parser.add_argument("--password", default=None, help="Super admin password (prefer env SUPER_ADMIN_PASSWORD)")
    parser.add_argument("--demo", action="store_true", help="Seed development demo dataset")
    args = parser.parse_args()

    if args.create_super_admin:
        Base.metadata.create_all(bind=engine)
        create_super_admin(args.email, args.name, args.password)
    if args.demo:
        seed_demo_data()
    if not args.create_super_admin and not args.demo:
        parser.print_help()
