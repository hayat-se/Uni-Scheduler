"""Genetic algorithm that builds the weekly timetable of one section.

The section's classes are generated from scratch. The classes of every other
section in the semester stay where they are; they come in as `busy` periods of
teachers and rooms, so the result fits around them.

Chromosome: one gene per teaching session, the index of a (day, start slot) in
that session's list of allowed placements. Rooms are not evolved: they are
chosen when a chromosome is decoded (the first free room of the right type,
keeping the section's theory classes in one room where possible).

Hard rules (each broken one costs HARD, so any valid timetable beats any
invalid one):
  * a section, a teacher or a room is never in two places at once; classes of
    two different groups of the section may run in parallel
  * a lab is 3 consecutive slots in a lab room; theory uses classrooms
  * nothing on Friday 12:30-2:30 (Jumma) and a session stays inside one day
  * the 1-slot and 2-slot sessions of a 3-credit course fall on different days
Preferences (soft penalties, lower is better):
  * periods the teacher marked unavailable
  * Friday afternoon and the last period of the day
  * idle gaps in the section's day, and days longer than six periods
  * a teacher teaching more than six periods in a day
  * the two sessions of a 3-credit course on consecutive days
  * theory classes of the section spread over several classrooms

Bit k of a day mask is slot k + 1, so overlap tests are single AND operations.
"""
from __future__ import annotations

import random
import time
from dataclasses import dataclass, field

DAYS = ('monday', 'tuesday', 'wednesday', 'thursday', 'friday')
SLOT_COUNT = 9
FRIDAY = 4
WEEK_PERIODS = len(DAYS) * SLOT_COUNT - 2          # the Jumma break takes two
SLOT_STARTS = ('8:30', '9:30', '10:30', '11:30', '12:30', '1:30', '2:30', '3:30', '4:30')
SLOT_ENDS = ('9:25', '10:25', '11:25', '12:25', '1:25', '2:25', '3:25', '4:25', '5:25')


def mask_of(start: int, length: int) -> int:
    return ((1 << length) - 1) << (start - 1)


JUMMA = mask_of(5, 2)
FRIDAY_AFTERNOON = mask_of(7, 3)
LAST_PERIOD = mask_of(9, 1)
NO_BUSY = (0, 0, 0, 0, 0)

HARD = 1000.0
W_UNAVAILABLE = 6.0        # per period at a time the teacher marked unavailable
W_FRIDAY_AFTERNOON = 2.0   # per period after the Jumma break
W_LAST_PERIOD = 1.0        # per session that runs into 4:30-5:25
W_GAP = 1.5                # per idle period between a section's classes
W_LONG_DAY = 2.0           # per period beyond MAX_SECTION_DAY in a section's day
W_TEACHER_DAY = 1.5        # per period beyond MAX_TEACHER_DAY in a teacher's day
W_ADJACENT_DAYS = 1.0      # the two sessions of a course on consecutive days
W_EXTRA_ROOM = 0.5         # each classroom beyond the first for the section's theory
MAX_SECTION_DAY = 6
MAX_TEACHER_DAY = 6

ELITE = 2
TOURNAMENT = 3
CROSSOVER_RATE = 0.9
SWAP_RATE = 0.2
LOCAL_SEARCH_RATE = 0.15
PATIENCE = 60              # generations without improvement before a valid run stops
GREEDY_SLACK = 1.0         # greedy start: any placement this close to the best
EPS = 1e-9


class InfeasibleError(ValueError):
    """The input cannot give a valid timetable; the message says why."""


def session_plan(course_type: str, credit_hours: int) -> tuple[list[int], str]:
    """Lengths of a course's weekly sessions and the slot type they are saved with."""
    if course_type == 'lab':
        return [3], 'lab'
    return {1: ([1], 'theory_1ch'), 2: ([2], 'theory_2ch'), 3: ([2, 1], 'theory_3ch')}[credit_hours]


def time_label(day: int, start: int, length: int) -> str:
    return f'{DAYS[day].capitalize()} {SLOT_STARTS[start - 1]}–{SLOT_ENDS[start + length - 2]}'


def idle_periods(occupied: int, day: int) -> int:
    """Empty periods between the first and the last class of a day."""
    if not occupied:
        return 0
    low = (occupied & -occupied).bit_length() - 1
    span = (1 << occupied.bit_length()) - (1 << low)
    idle = span & ~occupied
    if day == FRIDAY:
        idle &= ~JUMMA
    return idle.bit_count()


@dataclass
class Session:
    index: int
    assignment_id: str
    code: str
    teacher_id: str | None
    teacher_name: str
    group_id: str | None
    group_name: str
    length: int
    slot_type: str
    is_lab: bool
    rooms: list = field(default_factory=list)        # room indexes, in preference order
    room_set: frozenset = frozenset()
    placements: list = field(default_factory=list)   # (day, start)
    masks: list = field(default_factory=list)        # day mask of each placement
    where: dict = field(default_factory=dict)        # (day, start) -> placement index

    @property
    def label(self) -> str:
        return f'{self.code} ({self.group_name})' if self.group_id else self.code

    @property
    def teacher(self) -> str:
        return self.teacher_name or 'The teacher'


class Problem:
    def __init__(self, request):
        self.section_name = request.section_name or 'The section'
        self.rooms = list(request.rooms)
        room_at = {}
        for i, room in enumerate(self.rooms):
            if room.id in room_at:
                raise InfeasibleError(f'Room {room.name or room.id} is listed twice.')
            room_at[room.id] = i

        # What other sections already use, as day masks
        self.room_busy = [[0] * 5 for _ in self.rooms]
        self.teacher_busy: dict[str, list[int]] = {}
        for b in request.busy:
            day = DAYS.index(b.day)
            m = mask_of(b.start_slot, b.end_slot - b.start_slot + 1)
            r = room_at.get(b.room_id)
            if r is not None:
                self.room_busy[r][day] |= m
            if b.teacher_id:
                self.teacher_busy.setdefault(b.teacher_id, [0] * 5)[day] |= m

        self.unavailable: dict[str, list[int]] = {}
        for u in request.unavailable:
            self.unavailable.setdefault(u.teacher_id, [0] * 5)[DAYS.index(u.day)] |= mask_of(u.slot, 1)

        classrooms = [i for i, r in enumerate(self.rooms) if r.type == 'classroom']
        labs = [i for i, r in enumerate(self.rooms) if r.type == 'lab']

        self.sessions: list[Session] = []
        self.by_assignment: list[list[int]] = []
        seen = set()
        for a in request.assignments:
            code = a.course_code or 'A course'
            if a.id in seen:
                raise InfeasibleError(f'{code} is listed twice.')
            seen.add(a.id)
            lengths, slot_type = session_plan(a.course_type, a.credit_hours)
            is_lab = a.course_type == 'lab'
            pool = labs if is_lab else (classrooms or list(range(len(self.rooms))))
            if a.size:
                pool = [i for i in pool if not self.rooms[i].capacity or self.rooms[i].capacity >= a.size]
            if not pool:
                kind = 'lab room' if is_lab else 'room'
                big = f' big enough for {a.size} students' if a.size else ''
                raise InfeasibleError(f'There is no {kind}{big} for {code}.')
            busy = self.teacher_busy.get(a.teacher_id) if a.teacher_id else None

            indexes = []
            for length in lengths:
                s = Session(index=len(self.sessions), assignment_id=a.id, code=code,
                            teacher_id=a.teacher_id, teacher_name=a.teacher_name,
                            group_id=a.group_id, group_name=a.group_name or 'group',
                            length=length, slot_type=slot_type, is_lab=is_lab,
                            rooms=pool, room_set=frozenset(pool))
                for day in range(5):
                    for start in range(1, SLOT_COUNT - length + 2):
                        m = mask_of(start, length)
                        if day == FRIDAY and m & JUMMA:
                            continue
                        if busy and busy[day] & m:
                            continue
                        if all(self.room_busy[r][day] & m for r in pool):
                            continue
                        s.where[(day, start)] = len(s.placements)
                        s.placements.append((day, start))
                        s.masks.append(m)
                if not s.placements:
                    room = 'a lab room' if is_lab else 'a room'
                    raise InfeasibleError(
                        f'{s.label} cannot be placed: no {length}-slot period in the week is free '
                        f'for both {a.teacher_name or "its teacher"} and {room}.')
                indexes.append(s.index)
                self.sessions.append(s)
            self.by_assignment.append(indexes)

        whole = sum(s.length for s in self.sessions if not s.group_id)
        per_group: dict[str, int] = {}
        for s in self.sessions:
            if s.group_id:
                per_group[s.group_id] = per_group.get(s.group_id, 0) + s.length
        needed = whole + max(per_group.values(), default=0)
        if needed > WEEK_PERIODS:
            raise InfeasibleError(
                f'{self.section_name} needs {needed} periods a week, but a week has only {WEEK_PERIODS}.')

        n = len(self.sessions)
        # (i, j, overlap weight, same course): parallel groups do not clash as a section
        self.pairs = []
        for i in range(n):
            a = self.sessions[i]
            for j in range(i + 1, n):
                b = self.sessions[j]
                section_clash = not (a.group_id and b.group_id and a.group_id != b.group_id)
                teacher_clash = bool(a.teacher_id) and a.teacher_id == b.teacher_id
                self.pairs.append((i, j, int(section_clash) + int(teacher_clash),
                                   a.assignment_id == b.assignment_id))
        # Labs and the sessions with the fewest rooms pick their room first
        self.room_order = sorted(range(n), key=lambda i: (
            not self.sessions[i].is_lab, len(self.sessions[i].rooms), -self.sessions[i].length, i))

    # ---- decoding and cost ------------------------------------------------

    def assign_rooms(self, day, mask, detail=False):
        rooms = [None] * len(self.sessions)
        used: dict[int, list[int]] = {}
        room_busy = self.room_busy
        hard = 0
        home = None
        theory_rooms = set()
        issues = []
        for i in self.room_order:
            d = day[i]
            if d < 0:
                continue
            s = self.sessions[i]
            m = mask[i]
            choice = None
            if home is not None and not s.is_lab and home in s.room_set \
                    and not room_busy[home][d] & m and not (home in used and used[home][d] & m):
                choice = home
            else:
                for r in s.rooms:
                    if room_busy[r][d] & m:
                        continue
                    week = used.get(r)
                    if week and week[d] & m:
                        continue
                    choice = r
                    break
            if choice is None:
                def clash(r):
                    week = used.get(r)
                    return (room_busy[r][d] & m).bit_count() + ((week[d] & m).bit_count() if week else 0)
                choice = min(s.rooms, key=clash)
                hard += clash(choice)
                if detail:
                    issues.append(('room', i, None))
            week = used.get(choice)
            if week is None:
                week = used[choice] = [0] * 5
            week[d] |= m
            rooms[i] = choice
            if not s.is_lab and not s.group_id:
                if home is None:
                    home = choice
                theory_rooms.add(choice)
        return rooms, hard, max(0, len(theory_rooms) - 1), issues

    def evaluate(self, genes, detail=False):
        """Cost of a chromosome (lower is better). A gene of None is a session not placed yet."""
        sessions = self.sessions
        n = len(sessions)
        day = [-1] * n
        mask = [0] * n
        for i in range(n):
            g = genes[i]
            if g is not None:
                day[i] = sessions[i].placements[g][0]
                mask[i] = sessions[i].masks[g]

        hard = 0
        soft = 0.0
        issues = []
        for i, j, weight, same_course in self.pairs:
            di, dj = day[i], day[j]
            if di < 0 or dj < 0:
                continue
            if di == dj:
                if same_course:
                    hard += 1
                    if detail:
                        issues.append(('same_day', i, j))
                if weight:
                    overlap = (mask[i] & mask[j]).bit_count()
                    if overlap:
                        hard += overlap * weight
                        if detail:
                            issues.append(('overlap', i, j))
            elif same_course and abs(di - dj) == 1:
                soft += W_ADJACENT_DAYS

        rooms, room_hard, extra_rooms, room_issues = self.assign_rooms(day, mask, detail)
        hard += room_hard
        soft += extra_rooms * W_EXTRA_ROOM

        section_day = [0] * 5
        teacher_day: dict[str, list[int]] = {}
        for i in range(n):
            d = day[i]
            if d < 0:
                continue
            s = sessions[i]
            m = mask[i]
            section_day[d] |= m
            if d == FRIDAY:
                soft += (m & FRIDAY_AFTERNOON).bit_count() * W_FRIDAY_AFTERNOON
            if m & LAST_PERIOD:
                soft += W_LAST_PERIOD
            if s.teacher_id:
                off = self.unavailable.get(s.teacher_id)
                if off:
                    soft += (off[d] & m).bit_count() * W_UNAVAILABLE
                week = teacher_day.get(s.teacher_id)
                if week is None:
                    week = teacher_day[s.teacher_id] = [0] * 5
                week[d] |= m
        for d in range(5):
            occupied = section_day[d]
            if occupied:
                soft += idle_periods(occupied, d) * W_GAP
                extra = occupied.bit_count() - MAX_SECTION_DAY
                if extra > 0:
                    soft += extra * W_LONG_DAY
        for teacher_id, week in teacher_day.items():
            busy = self.teacher_busy.get(teacher_id, NO_BUSY)
            for d in range(5):
                if week[d]:
                    # only the periods this section adds beyond the limit
                    extra = (week[d] | busy[d]).bit_count() - max(MAX_TEACHER_DAY, busy[d].bit_count())
                    if extra > 0:
                        soft += extra * W_TEACHER_DAY

        cost = hard * HARD + soft
        if detail:
            return cost, hard, soft, rooms, issues + room_issues
        return cost, hard, soft, rooms

    # ---- genetic operators -------------------------------------------------

    def random_genes(self, rng):
        return [rng.randrange(len(s.placements)) for s in self.sessions]

    def greedy_genes(self, rng):
        """Most constrained sessions first, each at one of its cheapest placements."""
        genes = [None] * len(self.sessions)
        order = sorted(range(len(self.sessions)), key=lambda i: (
            len(self.sessions[i].placements), -self.sessions[i].length, rng.random()))
        for i in order:
            scored = []
            for p in range(len(self.sessions[i].placements)):
                genes[i] = p
                scored.append((self.evaluate(genes)[0], p))
            best = min(c for c, _ in scored)
            genes[i] = rng.choice([p for c, p in scored if c <= best + GREEDY_SLACK])
        return genes

    def crossover(self, a, b, rng):
        """Uniform crossover that keeps the sessions of one course together."""
        child = a[:]
        for indexes in self.by_assignment:
            if rng.random() < 0.5:
                for i in indexes:
                    child[i] = b[i]
        return child

    def mutate(self, genes, rng, rate):
        n = len(genes)
        for i in range(n):
            if rng.random() < rate:
                genes[i] = rng.randrange(len(self.sessions[i].placements))
        if n > 1 and rng.random() < SWAP_RATE:
            i, j = rng.sample(range(n), 2)
            a, b = self.sessions[i], self.sessions[j]
            if a.length == b.length:
                gi = a.where.get(b.placements[genes[j]])
                gj = b.where.get(a.placements[genes[i]])
                if gi is not None and gj is not None:
                    genes[i], genes[j] = gi, gj

    def improve(self, genes, rng, passes=1, focus=True, deadline=None):
        """Hill climbing: move one session at a time to its best placement."""
        n = len(self.sessions)
        cost, hard, _, _, issues = self.evaluate(genes, detail=True)
        for _ in range(passes):
            if focus and hard:
                targets = sorted({k for _, i, j in issues for k in (i, j) if k is not None})
            elif focus:
                targets = [rng.randrange(n)]
            else:
                targets = list(range(n))
            rng.shuffle(targets)
            improved = False
            for i in targets:
                if deadline is not None and time.monotonic() > deadline:
                    return genes, cost
                current = genes[i]
                best_p, best_cost = current, cost
                for p in range(len(self.sessions[i].placements)):
                    if p != current:
                        genes[i] = p
                        c = self.evaluate(genes)[0]
                        if c < best_cost - EPS:
                            best_p, best_cost = p, c
                genes[i] = best_p
                if best_p != current:
                    cost = best_cost
                    improved = True
            if not improved:
                break
            cost, hard, _, _, issues = self.evaluate(genes, detail=True)
        return genes, cost

    # ---- result --------------------------------------------------------------

    def describe_issues(self, genes, issues):
        out = []
        for kind, i, j in issues:
            a = self.sessions[i]
            day, start = a.placements[genes[i]]
            if kind == 'same_day':
                out.append(f'Both sessions of {a.code} are on {DAYS[day].capitalize()}.')
            elif kind == 'overlap':
                b = self.sessions[j]
                if a.teacher_id and a.teacher_id == b.teacher_id:
                    out.append(f'{a.teacher} would teach {a.label} and {b.label} at the same time '
                               f'on {DAYS[day].capitalize()}.')
                else:
                    out.append(f'{a.label} and {b.label} overlap on {DAYS[day].capitalize()}.')
            elif kind == 'room':
                room = 'lab room' if a.is_lab else 'classroom'
                out.append(f'No {room} is free for {a.label} on {time_label(day, start, a.length)}.')
        return list(dict.fromkeys(out))

    def describe_preferences(self, genes):
        notes = []
        friday = 0
        for i, s in enumerate(self.sessions):
            day, start = s.placements[genes[i]]
            m = s.masks[genes[i]]
            off = self.unavailable.get(s.teacher_id) if s.teacher_id else None
            if off and off[day] & m:
                notes.append(f'{s.label} is on {time_label(day, start, s.length)}, '
                             f'which {s.teacher_name or "the teacher"} marked as unavailable.')
            if day == FRIDAY and m & FRIDAY_AFTERNOON:
                friday += 1
        if friday:
            notes.append(f'{friday} class{"es are" if friday > 1 else " is"} on Friday afternoon.')
        return notes

    def result(self, genes, **stats):
        cost, hard, soft, rooms, issues = self.evaluate(genes, detail=True)
        slots = []
        for i, s in enumerate(self.sessions):
            day, start = s.placements[genes[i]]
            slots.append({
                'course_assignment_id': s.assignment_id,
                'day': DAYS[day],
                'start_slot': start,
                'end_slot': start + s.length - 1,
                'room_id': self.rooms[rooms[i]].id,
                'slot_type': s.slot_type,
            })
        slots.sort(key=lambda x: (DAYS.index(x['day']), x['start_slot']))
        return {
            'status': 'ok' if hard == 0 else 'conflicts',
            'slots': slots,
            'hard_violations': hard,
            'soft_penalty': round(soft, 2),
            'problems': self.describe_issues(genes, issues),
            'warnings': self.describe_preferences(genes),
            'stats': {'sessions': len(self.sessions), **stats},
        }


def tournament(scored, rng):
    best = None
    for _ in range(TOURNAMENT):
        candidate = scored[rng.randrange(len(scored))]
        if best is None or candidate[0] < best[0]:
            best = candidate
    return best[1]


def generate(request) -> dict:
    """Runs the genetic algorithm and returns the best timetable found."""
    started = time.monotonic()
    options = request.options
    seed = options.seed if options.seed is not None else random.SystemRandom().randrange(1, 2**31 - 1)
    rng = random.Random(seed)
    problem = Problem(request)
    n = len(problem.sessions)
    size = options.population
    search_end = started + options.time_limit * 0.85   # the rest is for the final polish
    polish_end = started + options.time_limit
    rate = min(0.5, 1.5 / n)

    greedy = max(2, size // 8)
    population = [problem.greedy_genes(rng) if k < greedy else problem.random_genes(rng)
                  for k in range(size)]
    scored = sorted(((problem.evaluate(g)[0], g) for g in population), key=lambda x: x[0])
    best_cost, best = scored[0][0], scored[0][1][:]

    generation = last_gain = 0
    while generation < options.generations and time.monotonic() < search_end and best_cost > EPS:
        if best_cost < HARD and generation - last_gain >= PATIENCE:
            break
        generation += 1
        children = [g[:] for _, g in scored[:ELITE]]
        while len(children) < size:
            a, b = tournament(scored, rng), tournament(scored, rng)
            child = problem.crossover(a, b, rng) if rng.random() < CROSSOVER_RATE else a[:]
            problem.mutate(child, rng, rate)
            if rng.random() < LOCAL_SEARCH_RATE:
                problem.improve(child, rng)
            children.append(child)
        scored = sorted(((problem.evaluate(g)[0], g) for g in children), key=lambda x: x[0])
        if scored[0][0] < best_cost - EPS:
            best_cost, best = scored[0][0], scored[0][1][:]
            last_gain = generation

    best, best_cost = problem.improve(best, rng, passes=4, focus=False, deadline=polish_end)
    return problem.result(
        best, seed=seed, generations=generation, population=size,
        elapsed_ms=round((time.monotonic() - started) * 1000))
