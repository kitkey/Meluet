"""Deterministic editable sequence layout; no I/O, clock, randomness or finish().

render(spec, drawing) mutates only the supplied Drawing. Repeating the same
validated input on that Drawing is a no-op, preserving subsequent manual edits.
Use a new Drawing for another input. Message labels are ordinary editable shapes
above the arrows, so even one-word labels have explicit padding and never mask
arrowheads. Self messages use a rectangular return loop, not a forbidden edge
whose endpoints have the same object id.
"""
import math
import textwrap
from language import tr

INK = '#252431'
ACCENT = '#6250cf'


def _text(value, field, limit):
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise ValueError(tr(f'Enter text for {field} (up to {limit} characters)', f'{field}: нужен непустой текст длиной до {limit} символов'))
    return value.strip()


def _wrapped(text, width, size):
    columns = max(4, int((width - 32) / (size * .72)))
    lines = []
    for row in text.splitlines():
        lines.extend(textwrap.wrap(row, columns, break_long_words=True,
                                   break_on_hyphens=False) or [''])
    return '\n'.join(lines), max(34, math.ceil(len(lines) * size * 1.5 + 24))


def render(spec, d):
    """Append a sequence diagram; caller owns title/frame via d.finish().

    1..12 participants; up to 100 messages. Reject invalid or oversized layouts
    before changing Drawing. Participant order and message order are preserved.
    """
    if not isinstance(spec, dict):
        raise ValueError(tr('Expected an object for the sequence diagram', 'Диаграмма последовательности должна быть объектом'))
    participants = spec.get('participants')
    messages = spec.get('messages')
    if not isinstance(participants, list) or not 1 <= len(participants) <= 12:
        raise ValueError(tr('Provide between 1 and 12 participants', 'participants: нужны от 1 до 12 участников'))
    if not isinstance(messages, list) or len(messages) > 100:
        raise ValueError(tr('Provide a list of up to 100 messages', 'messages: нужен список не длиннее 100 сообщений'))
    people, known = [], set()
    for p in participants:
        if not isinstance(p, dict):
            raise ValueError(tr('Each participant needs an id and label', 'Каждый участник должен содержать id и label'))
        key = _text(p.get('id'), 'participant.id', 100)
        if key in known:
            raise ValueError(tr(f'Duplicate participant ID {key}', f'Повторяется id участника: {key}'))
        known.add(key)
        people.append((key, _text(p.get('label'), 'participant.label', 160)))
    rows = []
    for message in messages:
        if not isinstance(message, dict):
            raise ValueError(tr('Each message needs from, to and label fields', 'Каждое сообщение должно содержать from, to и label'))
        a = _text(message.get('from'), 'message.from', 100)
        b = _text(message.get('to'), 'message.to', 100)
        if a not in known or b not in known:
            raise ValueError(tr('A message references an unknown participant', 'У сообщения указан неизвестный участник'))
        reply = message.get('reply', False)
        if type(reply) is not bool:
            raise ValueError(tr('Set message.reply to true or false', 'message.reply должен быть true или false'))
        rows.append((a, b, _text(message.get('label'), 'message.label', 300), reply))
    fingerprint = (tuple(people), tuple(rows))
    previous = getattr(d, '_sequence26_fingerprint', None)
    if previous is not None:
        if previous == fingerprint:
            return None
        raise ValueError(tr('Create a new Drawing for a different sequence', 'Для другой последовательности создайте новый Drawing'))
    if d.objects:
        raise ValueError(tr('Start with an empty Drawing for a sequence diagram', 'Диаграмме последовательности нужен пустой Drawing'))

    # Uniform columns keep chronology and direction readable, including self calls.
    has_loop = any(a == b for a, b, _, _ in rows)
    column = 384 if has_loop else 320
    header_w = 220
    headers = [_wrapped(name, header_w, 16) for _, name in people]
    header_h = max(64, max(h for _, h in headers))
    centres = {key: header_w / 2 + i * column for i, (key, _) in enumerate(people)}
    y = header_h + 70
    plan = []
    for a, b, label, reply in rows:
        span = abs(centres[a] - centres[b]) if a != b else 246
        width = min(320, span - 40)
        text, height = _wrapped(label, width, 15)
        # Shrink short labels to their actual text footprint, retaining 16px padding.
        longest = max(len(line) for line in text.split('\n'))
        width = max(76, min(width, math.ceil(longest * 15 * .72 + 32)))
        arrow_y = y + height + 12
        plan.append((a, b, text, reply, width, height, y, arrow_y))
        y = arrow_y + (74 if a == b else 32)
    bottom = max(header_h + 240, y + 20)
    total_width = header_w + (len(people) - 1) * column + (246 if has_loop else 0)
    if bottom > 9500 or total_width > 9500:
        raise ValueError(tr('The diagram is too large. Shorten the messages or labels.', 'Диаграмма слишком велика: сократите сообщения или подписи'))
    if 3 * len(people) + sum(8 if a == b else 4 for a, b, *_ in rows) + 2 > 1000:
        raise ValueError(tr('The diagram exceeds the limit of 1,000 objects', 'Диаграмма превышает лимит 1000 объектов'))

    def anchor(x, yy):
        return d.shape('ellipse', x - 1, yy - 1, 2, 2, '',
                       fill='none', stroke='none', z=0)

    for (key, _), (text, _) in zip(people, headers):
        cx = centres[key]
        top = d.shape('round', cx - header_w / 2, 0, header_w, header_h,
                      text, fill='#f0edfc', stroke='#d3cbee', ink=INK,
                      fontSize=16, align='center', strokeWidth=1.5, z=2)
        end = anchor(cx, bottom)
        d.edge(top, end, '', route='straight', arrow='none', dash=True,
               stroke='#c9c4d5', strokeWidth=1, z=-1)
    for a, b, text, reply, width, height, yy, arrow_y in plan:
        x1, x2 = centres[a], centres[b]
        color = '#787185' if reply else ACCENT
        style = dict(route='straight', dash=reply, stroke=color,
                     strokeWidth=1.8, z=0)
        start = anchor(x1, arrow_y)
        if a == b:
            elbow = x1 + 246
            corner1 = anchor(elbow, arrow_y)
            corner2 = anchor(elbow, arrow_y + 36)
            end = anchor(x1, arrow_y + 36)
            d.edge(start, corner1, '', arrow='none', **style)
            d.edge(corner1, corner2, '', arrow='none', **style)
            d.edge(corner2, end, '', arrow='end', **style)
            label_x = x1 + (246 - width) / 2
        else:
            end = anchor(x2, arrow_y)
            d.edge(start, end, '', arrow='end', **style)
            label_x = (x1 + x2 - width) / 2
        # A rect really paints its fill in SVG/PNG; bare label shapes do not.
        # This masks an intermediate participant's lifeline behind a long message.
        d.shape('rect', label_x, yy, width, height, text,
                fill='#faf9fd', stroke='none', fontSize=15, ink=color,
                align='center', z=3)
    d._sequence26_fingerprint = fingerprint
    return None
