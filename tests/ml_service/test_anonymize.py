import pytest

from ml.llm.anonymize import Anonymizer

PEOPLE = [{"name": "Алия Нурланова", "label": "Teacher"}, {"name": "Timur Sadykov", "label": "Student 1"}]


@pytest.mark.parametrize(("text", "expected"), [
    ("Здравствуйте, Алия Нурланова!", "Здравствуйте, Teacher!"),
    ("Спросите у Нурлановой Алии.", "Спросите у Teacher."),
    ("Thank you, Aliya. Mrs Nurlanova is here.", "Thank you, Teacher. Mrs Teacher is here."),
    ("Timur, solve it. Timur's answer.", "Student 1, solve it. Student 1 answer."),
    ("Тимур, реши. Тимуру пять, я жду Тимура.", "Student 1, реши. Student 1 пять, я жду Student 1."),
    ("спасибо тимур", "спасибо Student 1"),
    ("ТИМУР САДЫКОВ", "Student 1"),
])
def test_names_in_all_forms(text, expected):
    assert Anonymizer(PEOPLE)(text) == expected


def test_short_form_of_a_name():
    hide = Anonymizer([{"name": "Михаил Орлов", "label": "Student 1"}])
    assert hide("Здравствуй, Миша. Дайте Мише слово.") == "Здравствуй, Student 1. Дайте Student 1 слово."


@pytest.mark.filterwarnings("error")
def test_kazakh_and_russian_spelling():
    hide = Anonymizer([{"name": "Нұрлан Әбенов", "label": "Teacher"}, {"name": "Пётр Сергеев", "label": "Student 1"}])
    assert hide("Нурлан Абенов, Нұрлан, Nurlan Abenov") == "Teacher, Teacher, Teacher"
    assert hide("Петр Сергеев, Пётр, Петра, Petr") == "Student 1, Student 1, Student 1, Student 1"


def test_ordinary_words_stay():
    hide = Anonymizer([{"name": "Дана Серикова", "label": "Student 1"}, {"name": "Sam Lee", "label": "Student 2"}])
    text = "Пусть дана функция. Я решил сам. It is the same."
    assert hide(text) == text
    assert hide("Дана, реши. Bye, Sam!") == "Student 1, реши. Bye, Student 2!"
    assert Anonymizer(PEOPLE)("Дискриминант алгебраический, D = 12.") == "Дискриминант алгебраический, D = 12."


@pytest.mark.parametrize(("text", "label"), [
    ("Пишите на timur.s@mail.kz", "[email]"), ("Телефон +7 (701) 123-45-67", "[phone]"),
    ("Звоните 87011234567", "[phone]"), ("ИИН 050101500123", "[number]"),
    ("Карта 4400 1234 5678 9010", "[number]"), ("Инстаграм @timur_s", "[account]"),
    ("https://t.me/timur", "[link]"),
])
def test_contacts(text, label):
    result = Anonymizer()(text)
    assert label in result and "timur" not in result.lower() and not any(c.isdigit() for c in result)


def test_school_numbers_stay():
    text = "x = 1234567, 01:25, 2 + 2 = 4, 1914-1918, 3,14159265358"
    assert Anonymizer(PEOPLE)(text) == text


def test_names_are_not_shown_in_logs():
    assert "Алия" not in repr(Anonymizer(PEOPLE))
