from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import or_
from datetime import datetime, date, time, timedelta
from ..database import get_db
from ..models.user import User
from ..models.tracker import Goal, Task, Plan
from ..schemas.tracker import TaskCreate, TaskUpdate, TaskResponse
from ..utils.deps import get_current_user

router = APIRouter(prefix="/tasks", tags=["tasks"])
QUADRANT_PRIORITY = {"do": "high", "schedule": "high", "delegate": "medium", "eliminate": "low"}

def check_plan(db: Session, user_id: str, plan_id: str, goal_id: str | None = None) -> None:
    plans = db.query(Plan.id).join(Goal).filter(
        Plan.id == plan_id, Goal.user_id == user_id,
        Plan.deleted_at.is_(None), Goal.deleted_at.is_(None),
    )
    if goal_id is not None:
        plans = plans.filter(Plan.goal_id == goal_id)
    if not plans.first():
        raise HTTPException(404, "План не найден.")


def belongs_to_goal(goal_id: str):
    return or_(Task.goal_id == goal_id, Task.plan.has(Plan.goal_id == goal_id))


def active_tasks(db: Session, user_id: str):
    return db.query(Task).filter(
        Task.user_id == user_id, Task.deleted_at.is_(None),
        or_(Task.plan_id.is_(None), Task.plan.has(
            Plan.deleted_at.is_(None) & Plan.goal.has(Goal.deleted_at.is_(None)),
        )),
    )


@router.post("", response_model=TaskResponse)
async def create_task(data: TaskCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.connection().exec_driver_sql("BEGIN IMMEDIATE")
    values = data.model_dump()
    if data.eisenhower_quadrant is not None:
        values["priority"] = QUADRANT_PRIORITY[data.eisenhower_quadrant]
    if data.plan_id is not None:
        check_plan(db, user.id, data.plan_id, data.goal_id)
        values["goal_id"] = None
    elif data.goal_id is not None and not db.query(Goal.id).filter(
        Goal.id == data.goal_id, Goal.user_id == user.id, Goal.deleted_at.is_(None),
    ).first():
        raise HTTPException(404, "Цель не найдена.")
    task = Task(user_id=user.id, **values)
    if task.status == "completed":
        task.completed_at = datetime.utcnow()
    db.add(task)
    db.commit()
    db.refresh(task)
    return task

@router.get("", response_model=list[TaskResponse])
async def list_tasks(
    status: str = Query(None),
    plan_id: str = Query(None),
    goal_id: str = Query(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    q = active_tasks(db, user.id)
    if status:
        q = q.filter(Task.status == status)
    if plan_id:
        q = q.filter(Task.plan_id == plan_id)
    if goal_id:
        q = q.filter(belongs_to_goal(goal_id))
    return q.all()

@router.get("/today", response_model=list[TaskResponse])
async def tasks_today(day: date | None = None, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    start = datetime.combine(day or date.today(), time.min)
    return active_tasks(db, user.id).filter(
        Task.due_date >= start,
        Task.due_date < start + timedelta(days=1),
        Task.status.in_(["pending", "in_progress"])
    ).all()

@router.get("/{task_id}", response_model=TaskResponse)
async def get_task(task_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    task = active_tasks(db, user.id).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(404)
    return task

@router.patch("/{task_id}", response_model=TaskResponse)
async def update_task(task_id: str, data: TaskUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.connection().exec_driver_sql("BEGIN IMMEDIATE")
    task = active_tasks(db, user.id).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(404)
    update_data = data.model_dump(exclude_unset=True)
    quadrant = update_data.get("eisenhower_quadrant", task.eisenhower_quadrant)
    if quadrant in QUADRANT_PRIORITY and {"eisenhower_quadrant", "priority"} & update_data.keys():
        update_data["priority"] = QUADRANT_PRIORITY[quadrant]
    if "title" in update_data:
        title = (data.title or "").strip()
        if not 1 <= len(title) <= 200:
            raise HTTPException(422, "Введите название задачи длиной до 200 символов.")
        update_data["title"] = title
    if data.plan_id is not None:
        check_plan(db, user.id, data.plan_id)
        update_data["goal_id"] = None
    if "status" in update_data:
        if data.status is None:
            raise HTTPException(422, "Выберите статус задачи.")
        if data.status != task.status:
            task.completed_at = datetime.utcnow() if data.status == "completed" else None
    for k, v in update_data.items():
        setattr(task, k, v)
    db.add(task)
    db.flush()
    db.commit()
    db.refresh(task)
    return task

@router.delete("/{task_id}")
async def delete_task(task_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    task = active_tasks(db, user.id).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(404)
    task.deleted_at = datetime.utcnow()
    db.commit()
    return {"message": "Deleted"}
