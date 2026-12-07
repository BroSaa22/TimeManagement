from datetime import date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.tracker import Habit, HabitLog
from ..models.user import User
from ..utils.deps import get_current_user

router = APIRouter(prefix="/habits", tags=["habits"])


class HabitCreate(BaseModel):
    title: str = Field(min_length=1)
    description: str = ""
    frequency: Literal["daily", "weekly", "monthly"] = "daily"


class HabitLogRequest(BaseModel):
    date: date
    done: bool


class HabitResponse(BaseModel):
    id: str
    title: str
    description: str = ""
    frequency: str
    streak: int
    is_done_today: bool = False


def period_start(day: date, frequency: str) -> date:
    if frequency == "weekly":
        return day - timedelta(days=day.weekday())
    if frequency == "monthly":
        return day.replace(day=1)
    return day


def habit_response(habit: Habit, log_days: set[date], day: date) -> HabitResponse:
    completed = {period_start(log_day, habit.frequency) for log_day in log_days}
    current = period_start(day, habit.frequency)
    if current not in completed and current > date.min:
        current = period_start(current - timedelta(days=1), habit.frequency)

    streak = 0
    while current in completed:
        streak += 1
        if current == date.min:
            break
        current = period_start(current - timedelta(days=1), habit.frequency)

    return HabitResponse(
        id=habit.id, title=habit.title, description=habit.description or "",
        frequency=habit.frequency, streak=streak, is_done_today=day in log_days,
    )


@router.post("", response_model=HabitResponse)
async def create_habit(data: HabitCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    habit = Habit(user_id=user.id, **data.model_dump())
    db.add(habit)
    db.commit()
    return habit_response(habit, set(), date.today())


@router.get("", response_model=list[HabitResponse])
async def list_habits(day: date | None = None, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    today = day or date.today()
    habits = db.query(Habit).filter(Habit.user_id == user.id).all()
    log_days: dict[str, set[date]] = {habit.id: set() for habit in habits}
    entries = db.query(HabitLog.habit_id, HabitLog.date).join(Habit).filter(
        Habit.user_id == user.id, HabitLog.done.is_(True), HabitLog.date <= today,
    )
    for habit_id, log_day in entries:
        log_days[habit_id].add(log_day)
    return [habit_response(habit, log_days[habit.id], today) for habit in habits]


@router.post("/{habit_id}/log", response_model=HabitResponse)
async def log_habit(habit_id: str, data: HabitLogRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    habit = db.query(Habit).filter(Habit.id == habit_id, Habit.user_id == user.id).first()
    if not habit:
        raise HTTPException(404, "Привычка не найдена.")

    # Lock writes before reading logs so simultaneous toggles stay consistent.
    db.query(Habit).filter(Habit.id == habit_id).update({Habit.id: Habit.id}, synchronize_session=False)
    logs = db.query(HabitLog).filter(HabitLog.habit_id == habit_id, HabitLog.date == data.date)
    if data.done:
        log = logs.first()
        if log is None:
            db.add(HabitLog(habit_id=habit_id, date=data.date, done=True))
        else:
            log.done = True
    else:
        logs.delete(synchronize_session=False)

    db.flush()
    log_days = {
        log_day for (log_day,) in db.query(HabitLog.date).filter(
            HabitLog.habit_id == habit_id, HabitLog.done.is_(True), HabitLog.date <= data.date,
        )
    }
    result = habit_response(habit, log_days, data.date)
    habit.streak = result.streak
    habit.last_done_at = datetime.combine(max(log_days), datetime.min.time()) if log_days else None
    db.commit()
    return result
