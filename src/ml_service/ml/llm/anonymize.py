"""Replace names and contacts with neutral labels before any LLM call (FR-7.6, NFR-4.2).

The labels ("Teacher", "Student 1") come from the `participants` of the task. The table "label - name"
stays inside this object: it is never written to a prompt or a log. The API puts the names back.

A name is found in the forms that appear in a lesson:
- alone or together with the surname, in any order;
- in Russian cases: Тимур, Тимура, Тимуру;
- in the other script: Aliya - Алия;
- in Russian and Kazakh spelling: Нұрлан - Нурлан;
- as a common short form: Мария - Маша.

Known limit: a nickname that is not in SHORT_FORMS and names of other people stay in the text.
"""
from __future__ import annotations

import re

CONTACTS = [
    (re.compile(r"\bhttps?://\S+|\bwww\.\S+", re.IGNORECASE), "[link]"),
    (re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+"), "[email]"),
    (re.compile(r"(?<![\w.])@[A-Za-z]\w{3,}"), "[account]"),
    (re.compile(r"(?<!\d)(?:\d{4}[ -]?){3}\d{4}(?!\d)"), "[number]"),                     # bank card
    (re.compile(r"(?<!\d)\d{12}(?!\d)"), "[number]"),                                    # IIN
    (re.compile(r"(?<!\d)(?:\+\d|8)[\s(-]*\d{3}[\s)-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}(?!\d)"), "[phone]"),
]

SHORT_FORMS = {
    "александр": "саша", "александра": "саша", "алексей": "лёша", "анастасия": "настя", "анна": "аня",
    "артём": "тёма", "владимир": "вова", "дана": "даночка", "даниил": "даня", "данияр": "даня", "дарья": "даша",
    "дмитрий": "дима", "екатерина": "катя", "елена": "лена", "иван": "ваня", "ксения": "ксюша",
    "мария": "маша", "михаил": "миша", "наталья": "наташа", "николай": "коля", "ольга": "оля",
    "павел": "паша", "светлана": "света", "сергей": "серёжа", "софия": "соня", "татьяна": "таня",
    "юлия": "юля", "samuel": "sam", "daniel": "dan", "timothy": "tim", "michael": "mike",
}

# How a Cyrillic letter is written in Latin, and the other way round. Values are regular expressions.
TO_LATIN = {
    "а": "a", "ә": "[ae]", "б": "b", "в": "[vw]", "г": "g", "ғ": "gh?", "д": "d", "е": "(?:ye|e)", "ё": "(?:yo|io|e)",
    "ж": "(?:zh|j)", "з": "z", "и": "[iy]", "і": "[iy]", "й": "[iy]?", "к": "[kc]", "қ": "[kq]", "л": "l", "м": "m",
    "н": "n", "ң": "ng?", "о": "o", "ө": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ұ": "u", "ү": "u",
    "ф": "f", "х": "(?:kh|h)", "һ": "h", "ц": "(?:ts|c)", "ч": "ch", "ш": "sh", "щ": "(?:shch|sh)", "ъ": "",
    "ы": "[yi]", "ь": "['y]?", "э": "e", "ю": "(?:yu|iu|ju)", "я": "(?:ya|ia|ja|a)",
}
TO_CYRILLIC = {
    "shch": "щ", "sh": "ш", "ch": "ч", "zh": "ж", "kh": "[хқ]", "gh": "ғ", "ts": "ц", "ya": "я", "yu": "ю",
    "yo": "ё", "ye": "е", "a": "[аә]", "b": "б", "c": "[кс]", "d": "д", "e": "[еэ]", "f": "ф", "g": "[гғ]",
    "h": "[хһ]", "i": "[иіый]", "j": "[жд]ж?", "k": "[кқ]", "l": "ль?", "m": "м", "n": "[нң]", "o": "[оө]", "p": "п",
    "q": "қ", "r": "р", "s": "с", "t": "т", "u": "[уұү]", "v": "в", "w": "[ву]", "x": "кс", "y": "[ыйи]", "z": "з",
}
# Letters that replace each other in Russian and Kazakh spelling: Нұрлан - Нурлан, Пётр - Петр.
SAME_LETTERS = {c: f"[{group}]" for group in ("аә", "гғ", "её", "иі", "кқ", "нң", "оө", "уұү", "хһ") for c in group}
_LATIN_PARTS = re.compile("|".join(sorted(TO_CYRILLIC, key=len, reverse=True)))

# Russian case endings by the last letter of the name.
ENDINGS = {
    "а": "(?:а|ы|и|е|у|ой|ою|ей)", "я": "(?:я|и|е|ю|ей|ёй)", "й": "(?:й|я|ю|ем|е)", "ь": "(?:ь|я|ю|ем|е|и)",
    "": "(?:а|у|ом|ем|ым|е|ы|и)?",
}
SHORT_NAME = 4          # "Дана", "Вера", "Sam" are also ordinary words: such names need a capital letter


def _cyrillic(name: str) -> str:
    last = name[-1] if name[-1] in "аяйь" else ""
    stem = name[:-1] if last else name
    return "".join(SAME_LETTERS.get(c, re.escape(c)) for c in stem) + ENDINGS[last]


def _latin(name: str) -> str:
    return re.escape(name) + r"(?:'?s)?"


def _other_script(name: str) -> str:
    if re.search("[а-яёәғқңөұүһі]", name):
        return "".join(TO_LATIN.get(c, re.escape(c)) for c in name) + r"(?:'?s)?"
    last = "я" if name.endswith("ya") else "а" if name.endswith("a") else ""
    stem = name[: -len({"я": "ya", "а": "a", "": ""}[last])] if last else name
    return _LATIN_PARTS.sub(lambda m: TO_CYRILLIC[m[0]], stem) + ENDINGS[last]


def _word(name: str) -> str:
    """Regular expression for one word of a name in both scripts."""
    name = name.lower()
    own = _cyrillic(name) if re.search("[а-яёәғқңөұүһі]", name) else _latin(name)
    pattern = f"(?:{own}|{_other_script(name)})"
    if len(name) <= SHORT_NAME:
        return rf"(?=[A-ZА-ЯЁӘҒҚҢӨҰҮҺІ])(?i:{pattern})"
    return f"(?i:{pattern})"


class Anonymizer:
    """`participants` is the list from the `process_lesson` task: [{"name": ..., "label": ...}]."""

    def __init__(self, participants: list[dict] = ()):
        self._rules = []
        for person in participants:
            words = [w for w in re.split(r"[\s.,-]+", person["name"]) if len(w) > 1]
            words += [SHORT_FORMS[w.lower()] for w in words if w.lower() in SHORT_FORMS]
            if not words:
                continue
            one = "(?:" + "|".join(_word(w) for w in sorted(words, key=len, reverse=True)) + ")"
            self._rules.append((re.compile(rf"\b{one}(?:[ -]{one})*\b"), person["label"]))

    def __repr__(self) -> str:
        return f"Anonymizer({len(self._rules)} people)"          # no names in logs

    def __call__(self, text: str) -> str:
        for pattern, label in CONTACTS:
            text = pattern.sub(label, text)
        for pattern, label in self._rules:
            text = pattern.sub(label, text)
        return text
