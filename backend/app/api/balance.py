from datetime import date
import json
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, model_validator, field_validator
from sqlalchemy import case
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from ..database import get_db
from ..models.tracker import BalanceCheckIn, Task
from ..models.user import User
from ..utils.deps import get_current_user

router = APIRouter(prefix="/balance", tags=["balance"])
Score = Annotated[int, Field(ge=1, le=10, strict=True)]
AreaId = Annotated[str, Field(pattern=r"^[a-z][a-z0-9_-]{0,47}$")]
AreaLabel = Annotated[str, Field(min_length=1, max_length=40)]

DEFAULT_AREAS = {
    "career": "Карьера", "finances": "Финансы", "health": "Здоровье",
    "relationships": "Отношения", "learning": "Обучение", "rest": "Отдых",
    "environment": "Среда", "meaning": "Смысл",
}


class AreaSettings(BaseModel):
    areas: dict[AreaId, AreaLabel] = Field(min_length=1, max_length=12)

    @field_validator("areas")
    @classmethod
    def validate_labels(cls, areas):
        labels = {key: label.strip() for key, label in areas.items()}
        if not all(labels.values()):
            raise ValueError("Введите названия выбранных сфер.")
        if len({label.casefold() for label in labels.values()}) != len(labels):
            raise ValueError("Названия сфер должны отличаться.")
        return labels


class BalanceDraft(BaseModel):
    scores: dict[AreaId, Score] = Field(min_length=1, max_length=12)
    area_labels: dict[AreaId, AreaLabel] | None = None
    reflection: str = Field(default="", max_length=2000)
    next_step: str = Field(default="", max_length=160)

    @model_validator(mode="after")
    def label_scores(self):
        labels = self.area_labels
        if labels is None:
            if not self.scores.keys() <= DEFAULT_AREAS.keys():
                raise ValueError("Укажите названия добавленных сфер.")
            labels = {key: DEFAULT_AREAS[key] for key in self.scores}
        if labels.keys() != self.scores.keys():
            raise ValueError("Оценки и названия должны соответствовать одним и тем же сферам.")
        self.area_labels = AreaSettings(areas=labels).areas
        return self


class BalanceRecord(BalanceDraft):
    model_config = ConfigDict(from_attributes=True)

    day: date
    action_task_id: str | None


@router.get("", response_model=list[BalanceRecord])
def history(
    limit: int = Query(default=90, ge=1, le=365),
    before: date | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    records = db.query(BalanceCheckIn).filter(BalanceCheckIn.user_id == user.id)
    if before is not None:
        records = records.filter(BalanceCheckIn.day < before)
    return records.order_by(BalanceCheckIn.day.desc()).limit(limit).all()


def user_settings(user: User) -> dict:
    try:
        value = json.loads(user.settings_json or "{}")
    except (ValueError, TypeError):
        return {}
    return value if isinstance(value, dict) else {}


@router.get("/areas", response_model=AreaSettings)
def get_areas(user: User = Depends(get_current_user)):
    return AreaSettings(areas=user_settings(user).get("balance_areas", DEFAULT_AREAS))


@router.put("/areas", response_model=AreaSettings)
def set_areas(data: AreaSettings, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.connection().exec_driver_sql("BEGIN IMMEDIATE")
    db.refresh(user, ["settings_json"])
    settings_dump = user_settings(user)
    settings_dump["balance_areas"] = data.areas
    user.settings_json = json.dumps(settings_dump, ensure_ascii=False)
    db.commit()
    return data


@router.put("/{day}", response_model=BalanceRecord)
def save_checkin(
    day: date, data: BalanceDraft, user: User = Depends(get_current_user), db: Session = Depends(get_db),
):
    values = {
        "scores": data.scores, "area_labels": data.area_labels, "reflection": data.reflection.strip(),
        "next_step": data.next_step.strip(),
    }
    statement = insert(BalanceCheckIn).values(user_id=user.id, day=day, **values)
    db.execute(statement.on_conflict_do_update(
        index_elements=[BalanceCheckIn.user_id, BalanceCheckIn.day],
        set_={
            **values,
            "action_task_id": case(
                (BalanceCheckIn.next_step == statement.excluded.next_step, BalanceCheckIn.action_task_id),
                else_=None,
            ),
        },
    ))
    db.commit()
    return db.get(BalanceCheckIn, (user.id, day))


@router.delete("/{day}", status_code=204)
def delete_checkin(day: date, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    deleted = db.query(BalanceCheckIn).filter(
        BalanceCheckIn.user_id == user.id, BalanceCheckIn.day == day,
    ).delete(synchronize_session=False)
    if not deleted:
        raise HTTPException(404, "Оценка не найдена.")
    db.commit()


@router.post("/{day}/task", response_model=BalanceRecord)
def plan_next_step(day: date, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.connection().exec_driver_sql("BEGIN IMMEDIATE")
    checkin = db.get(BalanceCheckIn, (user.id, day))
    if checkin is None or not checkin.next_step:
        raise HTTPException(400, "Сохраните следующий шаг в оценке баланса.")
    task = db.get(Task, checkin.action_task_id) if checkin.action_task_id else None
    if task is None or task.deleted_at is not None:
        task = Task(
            user_id=user.id, title=checkin.next_step, priority="high", eisenhower_quadrant="schedule",
        )
        db.add(task)
        db.flush()
        checkin.action_task_id = task.id
    db.commit()
    return checkin
