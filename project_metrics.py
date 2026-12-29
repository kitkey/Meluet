"""Server-calculated columns for project tables. No user expressions are evaluated."""
import json
from decimal import Decimal, ROUND_HALF_UP, localcontext
from language import tr
from table_types import scalar

# First column is a label, inputs are contiguous, last column is calculated.
INPUTS = {"rice": 4, "okr": 3, "risk": 2}


def _metric(key, values):
    nums = [Decimal(s) if s else None for s in values]
    if key == "rice":
        reach, impact, confidence, effort = nums
        if any(v is not None and v < 0 for v in nums) or effort == 0:
            raise ValueError(tr(
                'Reach, impact, and confidence must be zero or higher. Effort must be greater than zero.',
                "Охват, влияние и уверенность не могут быть отрицательными. Затраты должны быть больше нуля."))
        if confidence is not None and confidence > 100:
            raise ValueError(tr(
                'Enter confidence as a percentage from 0 to 100.',
                "Уверенность указывается в процентах от 0 до 100."))
    if key == "risk" and any(v is not None and v not in (1, 2, 3, 4, 5) for v in nums):
        raise ValueError(tr(
            'Use whole numbers from 1 to 5 for probability and impact.',
            "Для вероятности и последствий выберите целое число от 1 до 5."))
    if None in nums:
        return ""
    if key == "rice":
        answer = reach * impact * confidence / (100 * effort)
    elif key == "okr":
        base, current, goal = nums
        if base == goal:
            raise ValueError(tr(
                'The starting value and target must differ.',
                "Начальное и целевое значения должны отличаться."))
        answer = (current - base) * 100 / (goal - base)
    else:
        answer = nums[0] * nums[1]
    if abs(answer) > 10**15:
        raise ValueError(tr(
            'The result is too large. Check the numbers.',
            "Результат слишком велик. Проверьте числа."))
    value = answer.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return format(value.normalize(), "f") if value else "0"


def calculate(obj, rows):
    key = obj.get("tableMetric")
    if type(key) is not str or key not in INPUTS:
        raise ValueError(tr('Unknown calculation method.', "Неизвестный способ расчёта."))
    width = INPUTS[key] + 2
    fields = obj.get("tableFields")
    if (not isinstance(fields, list) or len(fields) != width or
        any(not isinstance(f, dict) or f.get("type") != ("number" if i else "text")
            for i, f in enumerate(fields)) or any(len(row) != width for row in rows)):
        raise ValueError(tr(
            'Turn off calculations in table settings before changing columns.',
            "Для изменения столбцов сначала отключите расчёт в настройках таблицы."))
    if obj.get("tableGroup", 0) == width - 1:
        raise ValueError(tr(
            'You cannot group cards by a calculated field.',
            "Нельзя группировать карточки по вычисляемому полю."))
    with localcontext() as ctx:
        # Decimal inputs can include long strings of leading fractional zeroes.
        ctx.prec = 1050
        for line, row in enumerate(rows[1:], 2):
            try:
                for v in row[1:-1]:
                    scalar(v, {"type": "number"})
                row[-1] = _metric(key, row[1:-1])
            except ValueError as exc:
                raise ValueError(tr(
                    'Row {line}. {exc}',
                    "Строка {line}. {exc}").format(line=line, exc=exc)) from exc


def recalculate(obj, fail):
    if obj.get("type") != "table" or obj.get("tableMetric") is None:
        return
    # Malformed input is rejected without touching other changes in the batch.
    raw = obj.get("text")
    if not isinstance(raw, str) or len(raw) > 100000:
        fail(tr('Invalid table size.', "Некорректный объём таблицы."))
    try:
        rows = json.loads(raw)
    except (ValueError, RecursionError):
        fail(tr('Invalid table format.', "Некорректный формат таблицы."))
    if not isinstance(rows, list) or not 1 <= len(rows) <= 300 or any(
        not isinstance(row, list) or len(row) > 20 or
        any(not isinstance(v, str) or len(v) > 500 for v in row) for row in rows
    ):
        fail(tr('The table contains invalid cells.', "Таблица содержит некорректные ячейки."))
    try:
        calculate(obj, rows)
    except ValueError as exc:
        fail(str(exc))
    obj["text"] = json.dumps(rows, ensure_ascii=False, separators=(",", ":"))


def check_calculation(obj, rows):
    if obj.get("tableMetric") is None:
        return
    computed = [r[:] for r in rows]
    calculate(obj, computed)
    if computed != rows:
        raise ValueError(tr(
            'The calculated column does not match the source data.',
            "Значения в расчётном столбце не совпали с исходными данными."))
