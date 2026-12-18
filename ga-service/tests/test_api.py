from fastapi.testclient import TestClient

from app.main import app
from conftest import ROOMS, SECTION

client = TestClient(app)


def body(**overrides):
    data = {'section_id': 's4a', 'section_name': 'BSE 4A', 'assignments': SECTION, 'rooms': ROOMS,
            'options': {'seed': 3, 'time_limit': 30, 'generations': 200}}
    data.update(overrides)
    return data


def test_health():
    response = client.get('/health')
    assert response.status_code == 200
    assert response.json()['status'] == 'ok'


def test_generate_returns_a_timetable():
    response = client.post('/generate', json=body())
    assert response.status_code == 200
    data = response.json()
    assert data['status'] == 'ok'
    assert len(data['slots']) == 12
    assert set(data['slots'][0]) == {'course_assignment_id', 'day', 'start_slot', 'end_slot', 'room_id', 'slot_type'}


def test_impossible_input_is_explained():
    response = client.post('/generate', json=body(rooms=[{'id': 'r1', 'type': 'classroom'}]))
    assert response.status_code == 422
    assert 'lab room' in response.json()['detail']


def test_bad_input_is_rejected():
    bad = body(busy=[{'day': 'saturday', 'start_slot': 1, 'end_slot': 2}])
    assert client.post('/generate', json=bad).status_code == 422
    assert client.post('/generate', json=body(assignments=[])).status_code == 422


def test_cors_allows_the_local_app():
    response = client.options('/generate', headers={
        'Origin': 'http://localhost:5173', 'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type'})
    assert response.status_code == 200
    assert response.headers['access-control-allow-origin'] == 'http://localhost:5173'
