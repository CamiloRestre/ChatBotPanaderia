import re
from datetime import datetime, timedelta, timezone


COLOMBIA_TIMEZONE = timezone(timedelta(hours=-5))


def format_date(value):
    raw_value = str(value or "").strip()
    if not raw_value:
        return ""

    try:
        parsed = datetime.fromisoformat(raw_value.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=COLOMBIA_TIMEZONE)
        else:
            parsed = parsed.astimezone(COLOMBIA_TIMEZONE)
        return parsed.strftime("%d/%m/%Y %H:%M")
    except ValueError:
        return raw_value


def format_phone(value):
    raw_value = str(value or "").strip()
    digits = re.sub(r"\D", "", raw_value)
    if len(digits) == 12 and digits.startswith("57"):
        return digits[2:]
    return raw_value
