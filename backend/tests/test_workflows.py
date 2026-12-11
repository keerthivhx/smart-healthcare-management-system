from datetime import date, timedelta
import io
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.security import hash_password
from app.database.session import Base, get_db
from app.main import app
from app.models import User


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    db_path = tmp_path_factory.mktemp("db") / "test_smart_healthcare.db"
    engine = create_engine(f"sqlite:///{db_path.as_posix()}", connect_args={"check_same_thread": False})
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    # Create initial super admin directly in test DB
    db = TestingSessionLocal()
    sa = User(
        full_name="Test Super Admin",
        email="superadmin@example.org",
        password_hash=hash_password("SuperSecret123!"),
        role="super_admin",
        is_active=True,
        consent_given=True,
    )
    db.add(sa)
    db.commit()
    db.close()

    with TestClient(app) as tc:
        yield tc

    app.dependency_overrides.clear()


def _auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_complete_capstone_workflows(client: TestClient):
    # 1. Patient registration & login
    r = client.post(
        "/api/v1/auth/register/patient",
        json={
            "full_name": "Priya Nair",
            "email": "priya@example.org",
            "phone": "+91-9876500001",
            "password": "Password123!",
            "gender": "Female",
            "address": "Indiranagar, Bengaluru",
        },
    )
    assert r.status_code == 201, r.text
    patient_token = r.json()["access_token"]

    r = client.post(
        "/api/v1/auth/login",
        json={"email": "priya@example.org", "password": "Password123!", "expected_role": "patient"},
    )
    assert r.status_code == 200

    # Role mismatch check
    r_wrong = client.post(
        "/api/v1/auth/login",
        json={"email": "priya@example.org", "password": "Password123!", "expected_role": "doctor"},
    )
    assert r_wrong.status_code == 403

    # 2. Hospital registration (starts Pending, hidden from public search)
    r = client.post(
        "/api/v1/auth/register/hospital",
        json={
            "admin_full_name": "Admin Rao",
            "admin_email": "hospadmin@example.org",
            "password": "Password123!",
            "hospital_name": "Apollo Test Hospital",
            "address": "100 Residency Road",
            "city": "Bengaluru",
            "state": "Karnataka",
            "contact_number": "+91-80-11223344",
            "hospital_email": "contact@apollotest.example.org",
            "registration_number": "REG-TEST-001",
            "description": "Test multi-specialty facility",
        },
    )
    assert r.status_code == 201, r.text
    hosp_admin_token = r.json()["access_token"]
    hosp_id = r.json()["user"]["hospital_id"]

    # Pending hospital MUST NOT be visible to public search
    r_pub_before = client.get("/api/v1/hospitals")
    assert r_pub_before.status_code == 200
    assert all(h["id"] != hosp_id for h in r_pub_before.json())

    # 4. Super Admin login & hospital approval
    r_sa = client.post(
        "/api/v1/auth/login",
        json={"email": "superadmin@example.org", "password": "SuperSecret123!", "expected_role": "super_admin"},
    )
    assert r_sa.status_code == 200
    sa_token = r_sa.json()["access_token"]

    # Role-based access restriction: patient cannot approve hospital
    assert (
        client.post(
            f"/api/v1/super-admin/hospitals/{hosp_id}/verify",
            json={"status": "Approved"},
            headers=_auth_header(patient_token),
        ).status_code
        == 403
    )

    # Super Admin approves hospital
    r_approve = client.post(
        f"/api/v1/super-admin/hospitals/{hosp_id}/verify",
        json={"status": "Approved"},
        headers=_auth_header(sa_token),
    )
    assert r_approve.status_code == 200
    assert r_approve.json()["verification_status"] == "Approved"

    # 6. Searching approved hospitals
    r_pub_after = client.get("/api/v1/hospitals", params={"q": "Apollo", "city": "Bengaluru"})
    assert r_pub_after.status_code == 200
    assert len(r_pub_after.json()) == 1

    # Department & Bed management (13. Bed-status updates + validation)
    r_dept = client.post(
        "/api/v1/hospital-admin/departments",
        json={"name": "Cardiology", "head_name": "Dr. Heart", "floor_or_wing": "2nd Floor"},
        headers=_auth_header(hosp_admin_token),
    )
    assert r_dept.status_code == 201
    dept_id = r_dept.json()["id"]

    # Validation: occupied > total must fail
    r_bad_bed = client.put(
        "/api/v1/hospital-admin/beds",
        json={"bed_category": "ICU", "total_beds": 10, "occupied_beds": 12},
        headers=_auth_header(hosp_admin_token),
    )
    assert r_bad_bed.status_code == 422

    r_bed = client.put(
        "/api/v1/hospital-admin/beds",
        json={"bed_category": "ICU", "total_beds": 20, "occupied_beds": 11},
        headers=_auth_header(hosp_admin_token),
    )
    assert r_bed.status_code == 200
    assert r_bed.json()["available_beds"] == 9
    assert "updated_at" in r_bed.json()

    # Hospital Admin adds Doctor & Doctor logs in (2. Doctor login)
    r_add_doc = client.post(
        "/api/v1/hospital-admin/doctors",
        json={
            "full_name": "Dr. Vikram Sen",
            "email": "vikram.doc@example.org",
            "password": "Password123!",
            "qualifications": "MBBS, DM Cardiology",
            "specialization": "Cardiology",
            "experience_years": 12,
            "consultation_fee": 700,
            "department_ids": [dept_id],
        },
        headers=_auth_header(hosp_admin_token),
    )
    assert r_add_doc.status_code == 201, r_add_doc.text
    doctor_id = r_add_doc.json()["id"]

    r_doc_login = client.post(
        "/api/v1/auth/login",
        json={"email": "vikram.doc@example.org", "password": "Password123!", "expected_role": "doctor"},
    )
    assert r_doc_login.status_code == 200
    doc_token = r_doc_login.json()["access_token"]

    # 7. Search doctors by specialization
    r_doc_search = client.get("/api/v1/doctors", params={"specialization": "Cardiology"})
    assert r_doc_search.status_code == 200
    assert any(d["id"] == doctor_id for d in r_doc_search.json())

    # 8. Doctor schedule creation
    target_day = date.today() + timedelta(days=2)
    dow = target_day.weekday()
    r_sched = client.post(
        "/api/v1/doctor/schedules",
        json={
            "day_of_week": dow,
            "start_time": "10:00:00",
            "end_time": "12:00:00",
            "slot_duration_minutes": 30,
        },
        headers=_auth_header(doc_token),
    )
    assert r_sched.status_code == 201, r_sched.text

    # Fetch slots
    r_slots = client.get(f"/api/v1/doctors/{doctor_id}/slots", params={"target_date": target_day.isoformat()})
    assert r_slots.status_code == 200
    slots = r_slots.json()
    assert len(slots) == 4
    assert all(s["is_available"] for s in slots)

    # 9. Appointment booking
    r_book = client.post(
        "/api/v1/appointments",
        json={
            "hospital_id": hosp_id,
            "doctor_id": doctor_id,
            "appointment_date": target_day.isoformat(),
            "slot_start": "10:00:00",
            "reason_for_visit": "Checkup",
        },
        headers=_auth_header(patient_token),
    )
    assert r_book.status_code == 201, r_book.text
    apt_id = r_book.json()["id"]
    assert r_book.json()["status"] == "Pending"

    # 10. Prevention of double booking (same slot by another patient)
    r_p2 = client.post(
        "/api/v1/auth/register/patient",
        json={"full_name": "Second Patient", "email": "p2@example.org", "password": "Password123!"},
    )
    p2_token = r_p2.json()["access_token"]
    r_double = client.post(
        "/api/v1/appointments",
        json={
            "hospital_id": hosp_id,
            "doctor_id": doctor_id,
            "appointment_date": target_day.isoformat(),
            "slot_start": "10:00:00",
        },
        headers=_auth_header(p2_token),
    )
    assert r_double.status_code == 409

    # 19. Doctor confirms appointment -> generates queue token T-001
    r_conf = client.patch(
        f"/api/v1/appointments/{apt_id}/status",
        json={"status": "Confirmed"},
        headers=_auth_header(doc_token),
    )
    assert r_conf.status_code == 200
    assert r_conf.json()["status"] == "Confirmed"
    assert r_conf.json()["queue_info"]["token_code"] == "T-001"
    assert r_conf.json()["queue_info"]["patients_ahead"] == 0

    # Book second appointment & confirm -> T-002 with 1 patient ahead (~30 min)
    r_book2 = client.post(
        "/api/v1/appointments",
        json={
            "hospital_id": hosp_id,
            "doctor_id": doctor_id,
            "appointment_date": target_day.isoformat(),
            "slot_start": "10:30:00",
        },
        headers=_auth_header(p2_token),
    )
    assert r_book2.status_code == 201
    apt2_id = r_book2.json()["id"]
    r_conf2 = client.patch(
        f"/api/v1/appointments/{apt2_id}/status",
        json={"status": "Confirmed"},
        headers=_auth_header(doc_token),
    )
    assert r_conf2.json()["queue_info"]["token_code"] == "T-002"
    assert r_conf2.json()["queue_info"]["patients_ahead"] == 1
    assert r_conf2.json()["queue_info"]["estimated_wait_minutes"] == 30

    # 12. Reschedule appointment 1 to 11:00
    r_resched = client.post(
        f"/api/v1/appointments/{apt_id}/reschedule",
        json={"appointment_date": target_day.isoformat(), "slot_start": "11:00:00"},
        headers=_auth_header(patient_token),
    )
    assert r_resched.status_code == 200
    assert r_resched.json()["slot_start"] == "11:00:00"

    # 11. Cancel appointment 2
    r_cancel = client.post(f"/api/v1/appointments/{apt2_id}/cancel", headers=_auth_header(p2_token))
    assert r_cancel.status_code == 200
    assert r_cancel.json()["status"] == "Cancelled"

    # 14. Doctor leave blocks slots and notifies patient
    leave_day = target_day + timedelta(days=7)
    client.post(
        "/api/v1/doctor/schedules",
        json={
            "day_of_week": leave_day.weekday(),
            "start_time": "09:00:00",
            "end_time": "11:00:00",
            "slot_duration_minutes": 30,
        },
        headers=_auth_header(doc_token),
    )
    r_leave = client.post(
        "/api/v1/doctor/leaves",
        json={
            "start_date": leave_day.isoformat(),
            "end_date": leave_day.isoformat(),
            "reason_category": "Planned Leave",
            "reason": "Medical conference",
        },
        headers=_auth_header(doc_token),
    )
    assert r_leave.status_code == 201
    r_leave_slots = client.get(f"/api/v1/doctors/{doctor_id}/slots", params={"target_date": leave_day.isoformat()})
    assert all(not s["is_available"] for s in r_leave_slots.json())

    # 16. Prescription upload & OCR + 17. Confirmed medicine reminder creation
    img = Image.new("RGB", (400, 120), color="white")
    draw = ImageDraw.Draw(img)
    draw.text((10, 20), "Tab Paracetamol 500mg BD after food", fill="black")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)

    r_rx = client.post(
        "/api/v1/prescriptions/upload",
        files={"file": ("rx.png", buf, "image/png")},
        headers=_auth_header(patient_token),
    )
    assert r_rx.status_code == 201, r_rx.text
    rx_id = r_rx.json()["id"]
    assert r_rx.json()["review_status"] == "Pending Review"

    # Second patient cannot access first patient's private prescription file
    assert client.get(f"/api/v1/prescriptions/{rx_id}/file", headers=_auth_header(p2_token)).status_code == 404

    r_confirm_rx = client.post(
        f"/api/v1/prescriptions/{rx_id}/confirm",
        json={
            "medicines": [
                {
                    "medicine_name": "Paracetamol",
                    "dosage": "500 mg",
                    "frequency": "Twice daily",
                    "timing_instructions": "After meals",
                    "duration_days": 5,
                }
            ],
            "create_reminders": True,
            "default_times": ["08:00", "20:00"],
        },
        headers=_auth_header(patient_token),
    )
    assert r_confirm_rx.status_code == 200
    assert r_confirm_rx.json()["review_status"] == "Confirmed"

    r_rems = client.get("/api/v1/reminders", headers=_auth_header(patient_token))
    assert r_rems.status_code == 200
    assert len(r_rems.json()) == 1

    # Unconfirmed manual reminder must be rejected
    r_unconf_rem = client.post(
        "/api/v1/reminders",
        json={
            "medicine_name": "Ibuprofen",
            "confirmed_dosage": "400 mg",
            "reminder_times": "09:00",
            "start_date": date.today().isoformat(),
            "patient_confirmed": False,
        },
        headers=_auth_header(patient_token),
    )
    assert r_unconf_rem.status_code == 400

    # 18. Chatbot grounded DB response
    r_chat = client.post(
        "/api/v1/chatbot/message",
        json={"message": "Find Cardiology doctors at Apollo"},
        headers=_auth_header(patient_token),
    )
    assert r_chat.status_code == 200
    assert "Vikram" in r_chat.json()["reply"] or "Apollo" in r_chat.json()["reply"]
    assert "Disclaimer" in r_chat.json()["disclaimer"]

    # 20. Notifications retrieved & marked read
    r_notifs = client.get("/api/v1/notifications", headers=_auth_header(patient_token))
    assert r_notifs.status_code == 200
    assert len(r_notifs.json()) >= 2
    first_nid = r_notifs.json()[0]["id"]
    assert client.patch(f"/api/v1/notifications/{first_nid}/read", headers=_auth_header(patient_token)).status_code == 200

    # 15. Role-based access checks
    assert client.get("/api/v1/doctor/dashboard", headers=_auth_header(patient_token)).status_code == 403
    assert client.get("/api/v1/hospital-admin/doctors", headers=_auth_header(doc_token)).status_code == 403
    assert client.get("/api/v1/super-admin/analytics", headers=_auth_header(hosp_admin_token)).status_code == 403
