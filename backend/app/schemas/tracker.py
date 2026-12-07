from pydantic import BaseModel, Field, field_serializer
from datetime import datetime, timezone
from typing import Literal, Optional

TaskStatus = Literal["pending", "in_progress", "completed"]
EisenhowerQuadrant = Literal["do", "schedule", "delegate", "eliminate"]

class GoalCreate(BaseModel):
    title: str
    description: Optional[str] = None
    deadline: Optional[datetime] = None
    priority: str = "medium"

class GoalResponse(BaseModel):
    id: str
    title: str
    description: Optional[str]
    deadline: Optional[datetime]
    status: str
    priority: str
    created_at: datetime
    
    class Config:
        from_attributes = True

class PlanCreate(BaseModel):
    goal_id: str
    title: str = Field(min_length=1, max_length=200)

class TaskCreate(BaseModel):
    title: str = Field(min_length=1)
    status: TaskStatus = "pending"
    description: Optional[str] = None
    plan_id: Optional[str] = None
    goal_id: Optional[str] = None
    priority: str = "medium"
    estimated_minutes: Optional[int] = None
    due_date: Optional[datetime] = None
    tags_json: str = "[]"
    eisenhower_quadrant: EisenhowerQuadrant | None = None

class TaskUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    plan_id: Optional[str] = None
    priority: Optional[str] = None
    estimated_minutes: Optional[int] = None
    due_date: Optional[datetime] = None
    status: Optional[TaskStatus] = None
    tags_json: Optional[str] = None
    eisenhower_quadrant: EisenhowerQuadrant | None = None

class TaskResponse(BaseModel):
    id: str
    plan_id: Optional[str]
    title: str
    description: Optional[str]
    status: str
    priority: str
    estimated_minutes: Optional[int]
    due_date: Optional[datetime]
    tags_json: str
    created_at: datetime
    completed_at: Optional[datetime]
    eisenhower_quadrant: EisenhowerQuadrant | None = None
    
    class Config:
        from_attributes = True

class TimeEntryStart(BaseModel):
    task_id: str | None = None
    target_seconds: int | None = Field(default=None, ge=60, le=90 * 60)

class TimeEntryResponse(BaseModel):
    id: str
    task_id: str | None
    started_at: datetime
    ended_at: Optional[datetime]
    duration_sec: Optional[int]
    target_seconds: int | None = None

    @field_serializer("started_at", "ended_at")
    def serialize_utc(self, value: datetime | None) -> str | None:
        if value is None:
            return None
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()
    
    class Config:
        from_attributes = True
