from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import datetime, timedelta
from ..database import get_db
from ..models.user import User
from ..models.tracker import Task, TimeEntry
from ..schemas.tracker import TimeEntryStart, TimeEntryResponse
from ..utils.deps import get_current_user
from .tasks import active_tasks

router = APIRouter(prefix="/time-entries", tags=["time_entries"])

def active_entry(db: Session, user_id: str) -> TimeEntry | None:
    return db.query(TimeEntry).filter(
        TimeEntry.user_id == user_id, TimeEntry.ended_at.is_(None),
    ).order_by(TimeEntry.started_at.desc()).first()


@router.get("/active", response_model=TimeEntryResponse | None)
async def read_active_entry(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return active_entry(db, user.id)


@router.post("/start", response_model=TimeEntryResponse)
async def start_entry(data: TimeEntryStart, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if data.task_id is None and data.target_seconds is None:
        raise HTTPException(422, "Выберите задачу или задайте длительность фокуса.")
    db.query(User).filter(User.id == user.id).update({User.id: User.id}, synchronize_session=False)
    active = active_entry(db, user.id)
    if active:
        if active.task_id == data.task_id:
            return active
        raise HTTPException(409, "Сначала остановите активный таймер.")
    if data.task_id is not None:
        task = active_tasks(db, user.id).filter(Task.id == data.task_id).first()
        if not task:
            raise HTTPException(404, "Задача не найдена.")
    entry = TimeEntry(
        user_id=user.id, task_id=data.task_id, started_at=datetime.utcnow(),
        target_seconds=data.target_seconds,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry

@router.post("/{entry_id}/stop", response_model=TimeEntryResponse)
async def stop_entry(entry_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    entry = db.query(TimeEntry).filter(TimeEntry.id == entry_id, TimeEntry.user_id == user.id).first()
    if not entry:
        raise HTTPException(404)
    ended_at, seconds = stop_values(entry, datetime.utcnow())
    db.query(TimeEntry).filter(
        TimeEntry.id == entry_id, TimeEntry.ended_at.is_(None),
    ).update({TimeEntry.ended_at: ended_at, TimeEntry.duration_sec: seconds}, synchronize_session=False)
    db.commit()
    db.refresh(entry)
    return entry


def stop_values(entry: TimeEntry, ended_at: datetime) -> tuple[datetime, int]:
    if entry.target_seconds:
        ended_at = min(ended_at, entry.started_at + timedelta(seconds=entry.target_seconds))
    return ended_at, max(0, int((ended_at - entry.started_at).total_seconds()))

@router.get("", response_model=list[TimeEntryResponse])
async def list_entries(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.query(TimeEntry).filter(TimeEntry.user_id == user.id).all()
