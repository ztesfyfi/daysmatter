#!/usr/bin/env python3
"""Independently compare the embedded 1901-2100 lunar table with HKO text tables.

The Observatory files are downloaded only into the CI runner and are not
redistributed in the repository.
"""
from __future__ import annotations

import concurrent.futures
import datetime as dt
import re
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_FILE = ROOT / "lunar-data.js"
BASE_URL = "https://www.hko.gov.hk/en/gts/time/calendar/text/files/T{year}e.txt"
ROW_RE = re.compile(r"^\s*(\d{4})/(\d{1,2})/(\d{1,2})\s+(.*)$")
MONTH_RE = re.compile(r"^(\d+)(?:st|nd|rd|th)\s+Lunar\s+Month\b", re.IGNORECASE)
DAY_RE = re.compile(r"^(\d{1,2})\b")
SOURCE_RE = re.compile(r'\[(\d+),(\d+),(\d+),"([0-9]{4}-[0-9]{2}-[0-9]{2})",(\d+)\]')


def download_year(year: int) -> tuple[int, list[tuple[dt.date, int, int | None]]]:
    url = BASE_URL.format(year=year)
    request = urllib.request.Request(url, headers={"User-Agent": "DaysMatter lunar-data validation"})
    last_error = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                raw = response.read()
                declared_charset = response.headers.get_content_charset()
            # HKO's older text tables are not consistently UTF-8.
            # Try the server declaration and legacy Traditional-Chinese encodings.
            encodings = [declared_charset, "utf-8-sig", "big5", "cp950", "gb18030"]
            body = None
            for encoding in dict.fromkeys(item for item in encodings if item):
                try:
                    body = raw.decode(encoding)
                    break
                except UnicodeDecodeError:
                    continue
            if body is None:
                raise UnicodeError(f"HKO {year}: unsupported text encoding")
            rows = []
            for line in body.splitlines():
                match = ROW_RE.match(line)
                if not match:
                    continue
                y, month, day = map(int, match.group(1, 2, 3))
                if y != year:
                    continue
                rest = match.group(4).strip()
                month_match = MONTH_RE.match(rest)
                if month_match:
                    rows.append((dt.date(y, month, day), 1, int(month_match.group(1))))
                    continue
                day_match = DAY_RE.match(rest)
                if day_match:
                    rows.append((dt.date(y, month, day), int(day_match.group(1)), None))
            expected_count = 366 if (dt.date(year, 12, 31) - dt.date(year, 1, 1)).days == 365 else 365
            if len(rows) != expected_count:
                raise ValueError(f"HKO {year}: expected {expected_count} daily rows, got {len(rows)}")
            return year, rows
        except (OSError, UnicodeError, ValueError, urllib.error.URLError) as error:
            last_error = error
            if attempt < 2:
                time.sleep(attempt + 1)
    raise RuntimeError(f"Unable to validate HKO year {year}: {last_error}")


def load_expected() -> tuple[dict[dt.date, tuple[int, int, bool]], list[tuple[dt.date, int]]]:
    text = DATA_FILE.read_text(encoding="utf-8")
    months = [
        (int(y), int(month), bool(int(leap)), dt.date.fromisoformat(start), int(days))
        for y, month, leap, start, days in SOURCE_RE.findall(text)
    ]
    if len(months) != 2475:
        raise ValueError(f"Expected 2475 month records, found {len(months)}")
    expected: dict[dt.date, tuple[int, int, bool]] = {}
    starts = []
    first = dt.date(1901, 1, 1)
    last = dt.date(2100, 12, 31)
    for _, month, leap, start, days in months:
        if first <= start <= last:
            starts.append((start, month))
        for offset in range(days):
            date = start + dt.timedelta(days=offset)
            if first <= date <= last:
                expected[date] = (month, offset + 1, leap)
    if len(expected) != 73049:
        raise ValueError(f"Expected 73049 covered dates, found {len(expected)}")
    return expected, starts


def main() -> None:
    expected, expected_starts = load_expected()
    hko_rows = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(download_year, year) for year in range(1901, 2101)]
        for future in concurrent.futures.as_completed(futures):
            year, rows = future.result()
            hko_rows.extend(rows)
    hko_rows.sort(key=lambda item: item[0])

    hko_dates = [row[0] for row in hko_rows]
    if len(hko_rows) != 73049 or len(set(hko_dates)) != 73049:
        raise ValueError(f"HKO daily coverage mismatch: {len(hko_rows)} rows, {len(set(hko_dates))} unique dates")

    hko_starts = []
    checked = 0
    for date, lunar_day, month_label in hko_rows:
        record = expected.get(date)
        if record is None:
            raise ValueError(f"No embedded lunar record for HKO date {date}")
        expected_month, expected_day, _is_leap = record
        if lunar_day != expected_day:
            raise ValueError(f"Lunar day mismatch on {date}: HKO={lunar_day}, app={expected_day}")
        if month_label is not None:
            if expected_day != 1 or month_label != expected_month:
                raise ValueError(
                    f"Month-start mismatch on {date}: HKO={month_label}, app={expected_month}/{expected_day}"
                )
            hko_starts.append((date, month_label))
        elif expected_day == 1:
            raise ValueError(f"HKO did not mark lunar month start on {date}")
        checked += 1

    if hko_starts != expected_starts:
        for index, (actual, wanted) in enumerate(zip(hko_starts, expected_starts)):
            if actual != wanted:
                raise ValueError(f"HKO month-start sequence differs at index {index}: HKO={actual}, app={wanted}")
        raise ValueError(f"HKO month-start count mismatch: HKO={len(hko_starts)}, app={len(expected_starts)}")

    print(f"HKO independent comparison passed: {checked} days and {len(hko_starts)} month starts (1901-2100).")


if __name__ == "__main__":
    main()
