from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from ..database import get_db
from ..models.user import User
from ..models.tracker import Plan, Task, Goal
from ..schemas.tracker import PlanCreate
from ..utils.deps import get_current_user

router = APIRouter(prefix="/plans", tags=["plans"])

@router.post("", status_code=201)
async def create_plan(data: PlanCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    title = data.title.strip()
    if not title:
        raise HTTPException(422, "Введите название плана.")
    db.connection().exec_driver_sql("BEGIN IMMEDIATE")
    goal = db.query(Goal.id).filter(
        Goal.id == data.goal_id, Goal.user_id == user.id, Goal.deleted_at.is_(None),
    ).first()
    if not goal:
        raise HTTPException(404, "Цель не найдена.")
    plan = Plan(goal_id=data.goal_id, title=title)
    db.add(plan)
    db.commit()
    return {"id": plan.id, "goal_id": plan.goal_id, "title": plan.title}

@router.get("")
async def list_plans(
    goal_id: str = Query(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = (
        db.query(Plan)
        .join(Goal, Plan.goal_id == Goal.id)
        .filter(
            Goal.user_id == user.id,
            Plan.deleted_at.is_(None),
            Goal.deleted_at.is_(None),
        )
    )
    if goal_id:
        q = q.filter(Plan.goal_id == goal_id)
    plans = q.all()
    result = []
    for plan in plans:
        tasks = db.query(Task).filter(
            Task.plan_id == plan.id,
            Task.deleted_at.is_(None),
        ).all()
        result.append({
            "id": plan.id,
            "goal_id": plan.goal_id,
            "title": plan.title,
            "status": plan.status,
            "total_tasks": len(tasks),
            "completed_tasks": len([t for t in tasks if t.status == "completed"]),
        })
    return result
