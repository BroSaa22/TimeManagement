from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import datetime, timedelta
from ..database import get_db
from ..models.user import User
from ..models.tracker import TimeEntry
from ..utils.deps import get_current_user

router = APIRouter(prefix="/analytics", tags=["analytics"])

@router.get("/time-by-period")
async def time_by_period(
    period: str = Query("day"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    days = 7 if period == "week" else 30 if period == "month" else 1
    since = datetime.utcnow() - timedelta(days=days)
    
    entries = db.query(TimeEntry).filter(
        TimeEntry.user_id == user.id,
        TimeEntry.started_at >= since
    ).all()
    
    return {"total_seconds": sum(e.duration_sec or 0 for e in entries)}
