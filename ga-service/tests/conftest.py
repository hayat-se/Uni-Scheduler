"""Shared test data and an independent checker of every hard rule."""
import pytest

from app.models import GenerateRequest

ROOMS = [
    {'id': 'r301', 'name': 'Room-301', 'type': 'classroom', 'capacity': 50},
    {'id': 'r302', 'name': 'Room-302', 'type': 'classroom', 'capacity': 50},
    {'id': 'l401', 'name': 'Lab-401', 'type': 'lab', 'capacity': 30},
    {'id': 'l402', 'name': 'Lab-402', 'type': 'lab', 'capacity': 30},
]


def course(id, code, credit_hours, teacher, kind='theory', group=None, size=None):
    return {'id': id, 'course_code': code, 'course_type': kind, 'credit_hours': credit_hours,
            'teacher_id': teacher, 'teacher_name': f'Teacher {teacher}',
            'group_id': group, 'group_name': f'Group {group}' if group else '', 'size': size}


SECTION = [
    course('sda', 'SDA', 3, 't1'),
    course('dbs', 'DBS', 3, 't2'),
    course('dbsl', 'DBS-Lab', 1, 't2', 'lab'),
    course('oop', 'OOP', 3, 't3'),
    course('oopl', 'OOP-Lab', 1, 't3', 'lab'),
    course('math', 'MATH', 3, 't4'),
    course('eng', 'ENG', 2, 't5'),
    course('isl', 'ISL', 2, 't6'),
]


def make_request(**overrides):
    data = {
        'section_id': 's4a', 'section_name': 'BSE 4A',
        'assignments': SECTION, 'rooms': ROOMS, 'busy': [], 'unavailable': [],
        'options': {'seed': 7, 'time_limit': 30, 'generations': 300},
    }
    data.update(overrides)
    return GenerateRequest.model_validate(data)


def periods(slot):
    return set(range(slot['start_slot'], slot['end_slot'] + 1))


def broken_rules(request, result):
    """Checks a result against the rules without using the solver's code."""
    problems = []
    by_id = {a.id: a for a in request.assignments}
    rooms = {r.id: r for r in request.rooms}
    slots = result['slots']

    for a in request.assignments:
        mine = [s for s in slots if s['course_assignment_id'] == a.id]
        lengths = sorted(len(periods(s)) for s in mine)
        expected = [3] if a.course_type == 'lab' else {1: [1], 2: [2], 3: [1, 2]}[a.credit_hours]
        if lengths != expected:
            problems.append(f'{a.course_code}: sessions {lengths}, expected {expected}')
        if len({s['day'] for s in mine}) != len(mine):
            problems.append(f'{a.course_code}: two sessions on one day')
        for s in mine:
            if rooms[s['room_id']].type != ('lab' if a.course_type == 'lab' else 'classroom'):
                problems.append(f'{a.course_code}: wrong room type')

    for s in slots:
        if not 1 <= s['start_slot'] <= s['end_slot'] <= 9:
            problems.append(f'slot out of the day: {s}')
        if s['day'] == 'friday' and periods(s) & {5, 6}:
            problems.append(f'Jumma break used: {s}')

    for i, x in enumerate(slots):
        for y in slots[i + 1:]:
            if x['day'] != y['day'] or not periods(x) & periods(y):
                continue
            ax, ay = by_id[x['course_assignment_id']], by_id[y['course_assignment_id']]
            if not (ax.group_id and ay.group_id and ax.group_id != ay.group_id):
                problems.append(f'section clash: {ax.course_code} / {ay.course_code}')
            if ax.teacher_id and ax.teacher_id == ay.teacher_id:
                problems.append(f'teacher clash: {ax.course_code} / {ay.course_code}')
            if x['room_id'] == y['room_id']:
                problems.append(f'room clash: {ax.course_code} / {ay.course_code}')

    for b in request.busy:
        taken = set(range(b.start_slot, b.end_slot + 1))
        for s in slots:
            if s['day'] != b.day or not periods(s) & taken:
                continue
            a = by_id[s['course_assignment_id']]
            if b.teacher_id and b.teacher_id == a.teacher_id:
                problems.append(f'{a.course_code}: teacher busy in another section')
            if b.room_id and b.room_id == s['room_id']:
                problems.append(f'{a.course_code}: room booked by another section')
    return problems


@pytest.fixture
def request_factory():
    return make_request
