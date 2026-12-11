import json
import logging
from typing import List, Tuple

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.models import BedAvailability, Department, Doctor, Hospital

logger = logging.getLogger(__name__)

MEDICAL_DISCLAIMER = (
    "Disclaimer: This assistant provides hospital, doctor, schedule, and platform information from "
    "Smart Healthcare's verified database only. It does not provide medical diagnoses, prescribe medicines, "
    "or handle emergencies. For medical emergencies, contact local emergency services immediately."
)

DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def _build_database_context(db: Session, query: str) -> Tuple[str, List[dict]]:
    hospitals = db.scalars(
        select(Hospital)
        .options(
            joinedload(Hospital.departments),
            joinedload(Hospital.beds),
        )
        .where(Hospital.verification_status == "Approved", Hospital.is_active.is_(True))
        .order_by(Hospital.name.asc())
    ).unique().all()

    doctors = db.scalars(
        select(Doctor)
        .join(Hospital, Hospital.id == Doctor.hospital_id)
        .options(
            joinedload(Doctor.user),
            joinedload(Doctor.hospital),
            joinedload(Doctor.schedules),
        )
        .where(
            Doctor.is_active.is_(True),
            Hospital.verification_status == "Approved",
            Hospital.is_active.is_(True),
        )
        .order_by(Doctor.id.asc())
    ).unique().all()

    sources: List[dict] = []
    lines: List[str] = ["=== VERIFIED HOSPITALS IN DATABASE ==="]
    if not hospitals:
        lines.append("No approved hospitals are currently registered.")
    for h in hospitals:
        depts = [d.name for d in h.departments if d.is_active]
        bed_summary = []
        for b in h.beds:
            bed_summary.append(
                f"{b.bed_category}: {b.available_beds}/{b.total_beds} available (updated {b.updated_at.strftime('%Y-%m-%d %H:%M UTC')})"
            )
        lines.append(
            f"- Hospital #{h.id}: {h.name} | City: {h.city} | Address: {h.address} | "
            f"Phone: {h.contact_number} | Hours: {h.operating_hours or 'Not listed'} | "
            f"Departments: {', '.join(depts) if depts else 'None listed'} | "
            f"Reported Beds: {'; '.join(bed_summary) if bed_summary else 'Not reported'}"
        )
        sources.append({"type": "hospital", "id": h.id, "name": h.name, "city": h.city})

    lines.append("\n=== ACTIVE DOCTORS IN DATABASE ===")
    if not doctors:
        lines.append("No active doctors are currently listed.")
    for doc in doctors:
        sched_parts = []
        for s in sorted(doc.schedules, key=lambda x: (x.day_of_week, x.start_time)):
            if s.is_active:
                sched_parts.append(
                    f"{DAY_NAMES[s.day_of_week]} {s.start_time.strftime('%H:%M')}-{s.end_time.strftime('%H:%M')} ({s.slot_duration_minutes}m)"
                )
        avail_state = (
            "Emergency Unavailable"
            if doc.emergency_unavailable
            else ("Available" if doc.is_available else "Temporarily Unavailable")
        )
        lines.append(
            f"- Doctor #{doc.id}: {doc.user.full_name} | Specialization: {doc.specialization} | "
            f"Qualifications: {doc.qualifications} | Experience: {doc.experience_years} yrs | "
            f"Hospital: {doc.hospital.name} ({doc.hospital.city}) | Mode: {doc.consultation_mode} | "
            f"Fee: {doc.consultation_fee if doc.consultation_fee is not None else 'Not listed'} | "
            f"Status: {avail_state} | Schedule: {'; '.join(sched_parts) if sched_parts else 'Not configured'}"
        )
        sources.append(
            {
                "type": "doctor",
                "id": doc.id,
                "name": doc.user.full_name,
                "specialization": doc.specialization,
                "hospital": doc.hospital.name,
            }
        )

    return "\n".join(lines), sources


def _fallback_grounded_reply(db: Session, query: str) -> Tuple[str, List[dict]]:
    q = query.lower().strip()
    hospitals = db.scalars(
        select(Hospital)
        .options(joinedload(Hospital.departments), joinedload(Hospital.beds))
        .where(Hospital.verification_status == "Approved", Hospital.is_active.is_(True))
    ).unique().all()

    doctors = db.scalars(
        select(Doctor)
        .join(Hospital, Hospital.id == Doctor.hospital_id)
        .options(joinedload(Doctor.user), joinedload(Doctor.hospital), joinedload(Doctor.schedules))
        .where(
            Doctor.is_active.is_(True),
            Hospital.verification_status == "Approved",
            Hospital.is_active.is_(True),
        )
    ).unique().all()

    sources: List[dict] = []

    if any(k in q for k in ("diagnos", "prescrib", "what medicine", "which medicine", "symptom", "chest pain", "fever tablet")):
        return (
            "I cannot provide medical diagnoses or prescribe medications. Please consult a qualified doctor. "
            "You can search verified doctors by specialization on the Find Doctors page and book an appointment. "
            "If this is a medical emergency, please contact local emergency services immediately.",
            [],
        )

    if any(k in q for k in ("book", "appointment", "how to", "cancel", "reschedule", "token", "queue")):
        return (
            "To book an appointment on Smart Healthcare:\n"
            "1. Register or log in as a Patient.\n"
            "2. Open 'Find Doctors' or 'Explore Hospitals', filter by city or specialization, and pick a doctor.\n"
            "3. Choose an available date and open time slot and confirm your booking.\n"
            "4. Once confirmed, a queue token (e.g., T-001) and approximate wait estimate appear on your Patient Dashboard. "
            "You can also cancel or reschedule from your Appointments tab.",
            [],
        )

    if any(k in q for k in ("bed", "icu", "ward")):
        parts = ["Here is the latest hospital-reported bed availability (depends on hospital updates):"]
        for h in hospitals:
            if h.beds:
                cat_str = ", ".join(
                    f"{b.bed_category}: {b.available_beds} available / {b.total_beds} total (updated {b.updated_at.strftime('%Y-%m-%d %H:%M UTC')})"
                    for b in h.beds
                )
                parts.append(f"• {h.name} ({h.city}): {cat_str}")
                sources.append({"type": "hospital", "id": h.id, "name": h.name})
        if len(parts) == 1:
            return "No hospital bed availability reports are currently present in the database.", []
        return "\n".join(parts), sources

    # Match doctors by specialization, name, or city
    matched_docs = []
    for d in doctors:
        haystack = f"{d.user.full_name} {d.specialization} {d.hospital.name} {d.hospital.city} {d.qualifications}".lower()
        tokens = [t for t in q.replace("?", "").split() if len(t) > 2]
        if any(t in haystack for t in tokens):
            matched_docs.append(d)

    matched_hosps = []
    for h in hospitals:
        haystack = f"{h.name} {h.city} {h.address} {' '.join(d.name for d in h.departments)}".lower()
        tokens = [t for t in q.replace("?", "").split() if len(t) > 2]
        if any(t in haystack for t in tokens):
            matched_hosps.append(h)

    if matched_docs:
        parts = [f"Found {len(matched_docs)} matching doctor(s) in verified hospitals:"]
        for d in matched_docs[:6]:
            status_str = "Emergency Unavailable" if d.emergency_unavailable else ("Available" if d.is_available else "Unavailable")
            parts.append(
                f"• {d.user.full_name} — {d.specialization} ({d.qualifications}, {d.experience_years} yrs exp) "
                f"at {d.hospital.name}, {d.hospital.city}. Status: {status_str}."
            )
            sources.append({"type": "doctor", "id": d.id, "name": d.user.full_name, "hospital": d.hospital.name})
        return "\n".join(parts), sources

    if matched_hosps:
        parts = [f"Found {len(matched_hosps)} matching verified hospital(s):"]
        for h in matched_hosps[:5]:
            depts = ", ".join(d.name for d in h.departments if d.is_active) or "General"
            parts.append(f"• {h.name} ({h.city}) — {h.address}. Phone: {h.contact_number}. Departments: {depts}.")
            sources.append({"type": "hospital", "id": h.id, "name": h.name})
        return "\n".join(parts), sources

    # General summary if query asks to list hospitals or doctors
    if any(k in q for k in ("hospital", "doctor", "specialist", "list", "available", "all", "hello", "hi", "help")):
        hosp_names = ", ".join(f"{h.name} ({h.city})" for h in hospitals) or "None"
        specs = sorted({d.specialization for d in doctors})
        for h in hospitals:
            sources.append({"type": "hospital", "id": h.id, "name": h.name})
        return (
            f"Currently, {len(hospitals)} verified hospital(s) and {len(doctors)} active doctor(s) are registered:\n"
            f"• Hospitals: {hosp_names}\n"
            f"• Available Specializations: {', '.join(specs) if specs else 'None listed'}\n"
            "Ask me about a specific specialization (e.g., Cardiology, Pediatrics), hospital bed availability, or how to book an appointment.",
            sources,
        )

    return (
        "I could not find specific matching records in the database for your query. "
        "Please check our Hospitals or Find Doctors pages, or ask about a specific specialization, city, bed availability, or booking steps.",
        [],
    )


def generate_chatbot_response(db: Session, user_message: str) -> Tuple[str, List[dict], str]:
    db_context, all_sources = _build_database_context(db, user_message)

    if settings.GEMINI_API_KEY:
        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=settings.GEMINI_API_KEY)
            system_prompt = (
                "You are the Smart Healthcare Information Assistant.\n"
                "Rules you MUST follow strictly:\n"
                "1. Use ONLY the verified database context provided below as your source of truth for hospitals, doctors, schedules, and bed availability.\n"
                "2. NEVER invent hospitals, doctors, appointment slots, phone numbers, or bed counts. If something is not in the database context, clearly state that it is unavailable.\n"
                "3. NEVER provide medical diagnoses or prescribe medicines. Always advise consulting a qualified doctor.\n"
                "4. NEVER reveal private patient information.\n"
                "5. Keep answers concise, accurate, and helpful.\n\n"
                f"{db_context}"
            )
            response = client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=user_message,
                config=types.GenerateContentConfig(
                    system_instruction=system_prompt,
                    max_output_tokens=600,
                    temperature=0.2,
                ),
            )
            if response.text:
                return response.text.strip(), all_sources[:8], f"gemini ({settings.GEMINI_MODEL})"
        except Exception as exc:
            logger.warning("Gemini API call failed, using database-grounded fallback: %s", exc)

    reply, matched_sources = _fallback_grounded_reply(db, user_message)
    return reply, matched_sources, "database_grounded_fallback"
