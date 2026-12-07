from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from datetime import datetime
from ..database import get_db
from ..models.user import User
from ..models.tracker import Goal, Plan, Task, TimeEntry
from ..schemas.tracker import GoalCreate, GoalResponse
from ..utils.deps import get_current_user
from .time_entries import stop_values
from .tasks import belongs_to_goal

router = APIRouter(prefix="/goals", tags=["goals"])

@router.post("", response_model=GoalResponse)
async def create_goal(data: GoalCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    goal = Goal(user_id=user.id, **data.dict())
    db.add(goal)
    db.commit()
    db.refresh(goal)
    return goal

@router.get("", response_model=list[GoalResponse])
async def list_goals(
    status: str = Query(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Goal).filter(Goal.user_id == user.id, Goal.deleted_at.is_(None))
    if status:
        q = q.filter(Goal.status == status)
    return q.all()

@router.get("/{goal_id}", response_model=GoalResponse)
async def get_goal(goal_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    goal = db.query(Goal).filter(Goal.id == goal_id, Goal.user_id == user.id, Goal.deleted_at.is_(None)).first()
    if not goal:
        raise HTTPException(404)
    return goal

@router.patch("/{goal_id}", response_model=GoalResponse)
async def update_goal(goal_id: str, data: GoalCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    goal = db.query(Goal).filter(Goal.id == goal_id, Goal.user_id == user.id).first()
    if not goal:
        raise HTTPException(404)
    for k, v in data.dict(exclude_unset=True).items():
        setattr(goal, k, v)
    db.commit()
    return goal

@router.delete("/{goal_id}")
async def delete_goal(goal_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.connection().exec_driver_sql("BEGIN IMMEDIATE")
    goal = db.query(Goal).filter(Goal.id == goal_id, Goal.user_id == user.id, Goal.deleted_at.is_(None)).first()
    if not goal:
        raise HTTPException(404)
    now = datetime.utcnow()
    goal_tasks = db.query(Task).filter(belongs_to_goal(goal_id), Task.user_id == user.id)
    task_ids = goal_tasks.with_entities(Task.id)
    running = db.query(TimeEntry).filter(
        TimeEntry.user_id == user.id, TimeEntry.ended_at.is_(None), TimeEntry.task_id.in_(task_ids),
    ).all()
    for entry in running:
        entry.ended_at, entry.duration_sec = stop_values(entry, now)
    goal_tasks.filter(Task.deleted_at.is_(None)).update({Task.deleted_at: now}, synchronize_session=False)
    db.query(Plan).filter(Plan.goal_id == goal_id, Plan.deleted_at.is_(None)).update(
        {Plan.deleted_at: now}, synchronize_session=False,
    )
    goal.deleted_at = now
    db.commit()
    return {"message": "Deleted"}
