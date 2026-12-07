from sqlalchemy import Column, String, Text, Integer, DateTime, Boolean, ForeignKey, Date, JSON
from sqlalchemy.orm import relationship
from datetime import datetime
from uuid import uuid4
from ..database import Base

class Goal(Base):
    __tablename__ = "goals"

    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    title = Column(String, nullable=False)
    description = Column(Text)
    deadline = Column(DateTime)
    status = Column(String, default="active")
    priority = Column(String, default="medium")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    deleted_at = Column(DateTime)

    plans = relationship("Plan", back_populates="goal", cascade="all, delete-orphan")

class Plan(Base):
    __tablename__ = "plans"
    
    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    goal_id = Column(String, ForeignKey("goals.id"), nullable=False)
    title = Column(String, nullable=False)
    description = Column(Text)
    status = Column(String, default="pending")
    order_index = Column(Integer, default=0)
    deleted_at = Column(DateTime)
    
    goal = relationship("Goal", back_populates="plans")
    tasks = relationship("Task", back_populates="plan", cascade="all, delete-orphan")

class Task(Base):
    __tablename__ = "tasks"
    
    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    plan_id = Column(String, ForeignKey("plans.id"))
    goal_id = Column(String, ForeignKey("goals.id"))
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    title = Column(String, nullable=False)
    description = Column(Text)
    status = Column(String, default="pending")
    priority = Column(String, default="medium")
    eisenhower_quadrant = Column(String)
    estimated_minutes = Column(Integer)
    due_date = Column(DateTime)
    tags_json = Column(Text, default="[]")
    created_at = Column(DateTime, default=datetime.utcnow)
    completed_at = Column(DateTime)
    deleted_at = Column(DateTime)
    
    plan = relationship("Plan", back_populates="tasks")
    time_entries = relationship("TimeEntry", back_populates="task", cascade="all, delete-orphan")

class Tag(Base):
    __tablename__ = "tags"
    
    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    name = Column(String, nullable=False)
    color = Column(String, default="#6366f1")

class TimeEntry(Base):
    __tablename__ = "time_entries"
    
    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    task_id = Column(String, ForeignKey("tasks.id"))
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    started_at = Column(DateTime, nullable=False)
    ended_at = Column(DateTime)
    duration_sec = Column(Integer)
    target_seconds = Column(Integer)
    note = Column(Text)
    
    task = relationship("Task", back_populates="time_entries")

class Habit(Base):
    __tablename__ = "habits"

    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    user_id = Column(String, ForeignKey("users.id"), nullable=False)
    title = Column(String, nullable=False)
    description = Column(Text, nullable=True)
    frequency = Column(String, default="daily")
    streak = Column(Integer, default=0)
    last_done_at = Column(DateTime)

    logs = relationship("HabitLog", back_populates="habit", cascade="all, delete-orphan")

class HabitLog(Base):
    __tablename__ = "habit_logs"
    
    id = Column(String, primary_key=True, default=lambda: str(uuid4()))
    habit_id = Column(String, ForeignKey("habits.id"), nullable=False)
    date = Column(Date, nullable=False)
    done = Column(Boolean, default=False)
    
    habit = relationship("Habit", back_populates="logs")


class BalanceCheckIn(Base):
    __tablename__ = "balance_checkins"

    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day = Column(Date, primary_key=True)
    scores = Column(JSON, nullable=False)
    area_labels = Column(JSON)
    reflection = Column(Text, nullable=False)
    next_step = Column(String, nullable=False)
    action_task_id = Column(String, ForeignKey("tasks.id", ondelete="SET NULL"))
