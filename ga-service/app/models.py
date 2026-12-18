"""Request and response bodies of the timetable generator."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator

Day = Literal['monday', 'tuesday', 'wednesday', 'thursday', 'friday']
Id = Field(min_length=1, max_length=64)


class Assignment(BaseModel):
    """A course taught to the section (or to one of its groups) by one teacher."""
    id: str = Id
    course_code: str = Field(default='', max_length=40)
    course_type: Literal['theory', 'lab']
    credit_hours: int = Field(ge=1, le=3)
    teacher_id: Optional[str] = Field(default=None, max_length=64)
    teacher_name: str = Field(default='', max_length=160)
    group_id: Optional[str] = Field(default=None, max_length=64)
    group_name: str = Field(default='', max_length=120)
    size: Optional[int] = Field(default=None, ge=1, le=2000, description='Students, when known')


class Room(BaseModel):
    id: str = Id
    name: str = Field(default='', max_length=80)
    type: Literal['classroom', 'lab']
    capacity: int = Field(default=0, ge=0, le=100000)


class Busy(BaseModel):
    """A class of another section that stays where it is."""
    day: Day
    start_slot: int = Field(ge=1, le=9)
    end_slot: int = Field(ge=1, le=9)
    teacher_id: Optional[str] = Field(default=None, max_length=64)
    room_id: Optional[str] = Field(default=None, max_length=64)

    @model_validator(mode='after')
    def _ordered(self):
        if self.end_slot < self.start_slot:
            raise ValueError('end_slot must not be before start_slot')
        return self


class Unavailable(BaseModel):
    """A period a teacher marked as unavailable (a preference, not a rule)."""
    teacher_id: str = Id
    day: Day
    slot: int = Field(ge=1, le=9)


class Options(BaseModel):
    seed: Optional[int] = Field(default=None, ge=0, le=2**31 - 1)
    time_limit: float = Field(default=15, gt=0, le=60, description='Seconds')
    population: int = Field(default=60, ge=10, le=300)
    generations: int = Field(default=400, ge=1, le=5000)


class GenerateRequest(BaseModel):
    section_id: str = Id
    section_name: str = Field(default='', max_length=80)
    assignments: list[Assignment] = Field(min_length=1, max_length=40)
    rooms: list[Room] = Field(min_length=1, max_length=300)
    busy: list[Busy] = Field(default_factory=list, max_length=5000)
    unavailable: list[Unavailable] = Field(default_factory=list, max_length=20000)
    options: Options = Field(default_factory=Options)


class GeneratedSlot(BaseModel):
    course_assignment_id: str
    day: Day
    start_slot: int
    end_slot: int
    room_id: str
    slot_type: Literal['theory_1ch', 'theory_2ch', 'theory_3ch', 'lab']


class GenerateResponse(BaseModel):
    status: Literal['ok', 'conflicts']
    slots: list[GeneratedSlot]
    hard_violations: int = Field(description='Broken rules left in the best timetable found (0 when ok)')
    soft_penalty: float = Field(description='Sum of the preference penalties; lower is better')
    problems: list[str] = Field(description='The broken rules, in words')
    warnings: list[str] = Field(description='Preferences that could not be met')
    stats: dict
