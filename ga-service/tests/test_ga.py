import pytest

from app.ga import InfeasibleError, generate, idle_periods, mask_of
from conftest import SECTION, broken_rules, course, make_request

DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']


def busy_all_day(day, **who):
    return {'day': day, 'start_slot': 1, 'end_slot': 9, **who}


def test_builds_a_valid_timetable():
    request = make_request()
    result = generate(request)
    assert result['status'] == 'ok'
    assert result['hard_violations'] == 0
    assert result['problems'] == []
    assert broken_rules(request, result) == []
    # 3 + 3 + 3 + 3 + 3 + 3 + 2 + 2 periods; 3-credit courses come as 2 + 1
    assert sum(s['end_slot'] - s['start_slot'] + 1 for s in result['slots']) == 22
    assert len(result['slots']) == 12


def test_fits_around_other_sections():
    busy = [busy_all_day(d, teacher_id='t1') for d in ('monday', 'tuesday')]
    busy += [busy_all_day(d, room_id='l401') for d in DAYS]
    busy += [busy_all_day(d, room_id='r301') for d in ('wednesday', 'thursday')]
    request = make_request(busy=busy)
    result = generate(request)
    assert result['status'] == 'ok'
    assert broken_rules(request, result) == []
    sda_days = {s['day'] for s in result['slots'] if s['course_assignment_id'] == 'sda'}
    assert not sda_days & {'monday', 'tuesday'}
    assert all(s['room_id'] != 'l401' for s in result['slots'])


def test_avoids_unavailable_periods_when_it_can():
    unavailable = [{'teacher_id': 't1', 'day': d, 'slot': n} for d in ('monday', 'tuesday') for n in range(1, 10)]
    request = make_request(unavailable=unavailable)
    result = generate(request)
    assert result['status'] == 'ok'
    sda_days = {s['day'] for s in result['slots'] if s['course_assignment_id'] == 'sda'}
    assert not sda_days & {'monday', 'tuesday'}
    assert not any('SDA' in w for w in result['warnings'])


def test_groups_of_a_section_can_run_in_parallel():
    # Each group teacher is free only on Monday 8:30-10:25, so the two group
    # classes must share that time
    only_monday_morning = [{'day': 'monday', 'start_slot': 3, 'end_slot': 9}] + \
        [busy_all_day(d) for d in DAYS[1:]]
    busy = [dict(b, teacher_id=t) for t in ('ga', 'gb') for b in only_monday_morning]
    assignments = SECTION[:4] + [
        course('elective-a', 'AI', 2, 'ga', group='a'),
        course('elective-b', 'HCI', 2, 'gb', group='b'),
    ]
    request = make_request(assignments=assignments, busy=busy)
    result = generate(request)
    assert result['status'] == 'ok'
    assert broken_rules(request, result) == []
    a = next(s for s in result['slots'] if s['course_assignment_id'] == 'elective-a')
    b = next(s for s in result['slots'] if s['course_assignment_id'] == 'elective-b')
    assert (a['day'], a['start_slot']) == (b['day'], b['start_slot']) == ('monday', 1)
    assert a['room_id'] != b['room_id']


def test_reports_conflicts_it_cannot_avoid():
    # One teacher, free only on Monday 8:30-10:25, teaches two 2-credit courses
    only_monday_morning = [{'day': 'monday', 'start_slot': 3, 'end_slot': 9, 'teacher_id': 'x'}] + \
        [busy_all_day(d, teacher_id='x') for d in DAYS[1:]]
    request = make_request(
        assignments=[course('c1', 'C1', 2, 'x'), course('c2', 'C2', 2, 'x')],
        busy=only_monday_morning)
    result = generate(request)
    assert result['status'] == 'conflicts'
    assert result['hard_violations'] > 0
    assert any('at the same time' in p for p in result['problems'])


def test_reports_a_missing_lab_room():
    request = make_request(assignments=[course('dbsl', 'DBS-Lab', 1, 't2', 'lab')],
                           rooms=[{'id': 'r1', 'type': 'classroom'}])
    with pytest.raises(InfeasibleError, match='no lab room for DBS-Lab'):
        generate(request)


def test_theory_uses_a_lab_when_there_is_no_classroom():
    request = make_request(assignments=[course('eng', 'ENG', 2, 't5')], rooms=[{'id': 'l1', 'type': 'lab'}])
    assert generate(request)['status'] == 'ok'


def test_reports_a_teacher_without_free_time():
    busy = [busy_all_day(d, teacher_id='t1') for d in DAYS]
    with pytest.raises(InfeasibleError, match='SDA cannot be placed'):
        generate(make_request(busy=busy))


def test_reports_a_week_that_is_too_full():
    assignments = [course(f'c{k}', f'C{k}', 3, f't{k}') for k in range(15)]   # 45 periods
    with pytest.raises(InfeasibleError, match='needs 45 periods'):
        generate(make_request(assignments=assignments))


def test_rooms_too_small_for_a_group_are_skipped():
    request = make_request(assignments=[course('big', 'BIG', 2, 't1', size=40)],
                           rooms=[{'id': 'small', 'type': 'classroom', 'capacity': 30},
                                  {'id': 'large', 'type': 'classroom', 'capacity': 60}])
    result = generate(request)
    assert {s['room_id'] for s in result['slots']} == {'large'}


def test_same_seed_gives_the_same_timetable():
    options = {'seed': 11, 'time_limit': 60, 'generations': 30}
    first = generate(make_request(options=options))
    second = generate(make_request(options=options))
    assert first['slots'] == second['slots']
    assert first['stats']['seed'] == 11


def test_idle_periods_ignore_the_jumma_break():
    assert idle_periods(mask_of(1, 2) | mask_of(4, 1), 0) == 1
    assert idle_periods(mask_of(3, 2) | mask_of(7, 2), 4) == 0   # Friday 5-6 is the break
    assert idle_periods(0, 0) == 0
