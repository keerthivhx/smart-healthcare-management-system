import json
import secrets
from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import get_optional_user
from app.database.session import get_db
from app.models import ChatbotConversation, User
from app.schemas.health import ChatbotMessageRequest, ChatbotMessageResponse
from app.services.chatbot_service import MEDICAL_DISCLAIMER, generate_chatbot_response

router = APIRouter(prefix="/chatbot", tags=["AI Healthcare Assistant"])


@router.post("/message", response_model=ChatbotMessageResponse)
def send_chatbot_message(
    payload: ChatbotMessageRequest,
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    session_id = payload.session_id or secrets.token_hex(12)

    db.add(
        ChatbotConversation(
            session_id=session_id,
            user_id=current_user.id if current_user else None,
            role="user",
            message=payload.message.strip(),
        )
    )

    reply, sources, ai_mode = generate_chatbot_response(db, payload.message.strip())

    db.add(
        ChatbotConversation(
            session_id=session_id,
            user_id=current_user.id if current_user else None,
            role="assistant",
            message=reply,
            sources_json=json.dumps(sources),
        )
    )
    db.commit()

    return ChatbotMessageResponse(
        session_id=session_id,
        reply=reply,
        disclaimer=MEDICAL_DISCLAIMER,
        sources=sources,
        ai_mode=ai_mode,
    )


@router.get("/history/{session_id}")
def get_chatbot_history(
    session_id: str,
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    stmt = (
        select(ChatbotConversation)
        .where(ChatbotConversation.session_id == session_id)
        .order_by(ChatbotConversation.created_at.asc())
    )
    rows = db.scalars(stmt).all()
    return [
        {
            "id": r.id,
            "role": r.role,
            "message": r.message,
            "sources": json.loads(r.sources_json) if r.sources_json else [],
            "created_at": r.created_at,
        }
        for r in rows
        if r.user_id is None or (current_user and r.user_id == current_user.id)
    ]
