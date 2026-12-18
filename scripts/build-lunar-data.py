#!/usr/bin/env python3
"""Build the app's compact lunar month-start table from ChineseZodiac.com open data.

Input:  data/upstream/lunar-months.json
Output: lunar-data.js

Only month starts and month lengths are retained. Lunar days 2..29/30 are
resolved at runtime by adding an offset to the month's Gregorian start date.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SOURCE = ROOT / "data" / "upstream" / "lunar-months.json"
DEFAULT_OUTPUT = ROOT / "lunar-data.js"
ATTRIBUTION = "Chinese calendar data by chinesezodiac.com, CC BY 4.0, https://chinesezodiac.com/data/chinese-calendar"


def parse_date(value: str) -> dt.date:
    return dt.date.fromisoformat(value)


def load_rows(path: Path) -> tuple[dict, list[dict]]:
    source = json.loads(path.read_text(encoding="utf-8"))
    if source.get("licence") != "CC-BY-4.0":
        raise ValueError("Unexpected upstream licence; expected CC-BY-4.0")
    if "chinesezodiac.com" not in source.get("attribution", "").lower():
        raise ValueError("Missing ChineseZodiac.com attribution")
    rows = source.get("rows")
    if not isinstance(rows, list) or not rows:
        raise ValueError("Upstream rows are missing")
    selected = [r for r in rows if 1900 <= int(r["lunar_year"]) <= 2100]
    return source, selected


def validate(rows: list[dict]) -> None:
    previous_end = None
    keys = set()
    years: dict[int, list[dict]] = {}
    for row in rows:
        year = int(row["lunar_year"])
        month = int(row["month"])
        leap = bool(row["is_leap_month"])
        start = parse_date(row["start"])
        end = parse_date(row["end"])
        days = int(row["days"])
        if not 1 <= month <= 12 or days not in (29, 30):
            raise ValueError(f"Invalid lunar month record: {row}")
        if (end - start).days + 1 != days:
            raise ValueError(f"Month length mismatch: {row}")
        key = (year, month, leap)
        if key in keys:
            raise ValueError(f"Duplicate lunar month: {key}")
        keys.add(key)
        if previous_end is not None and start != previous_end + dt.timedelta(days=1):
            raise ValueError(f"Non-contiguous month table near {row['start']}")
        previous_end = end
        years.setdefault(year, []).append(row)

    # 1900 is deliberately partial to bridge the first days of Gregorian 1901.
    if [int(r["month"]) for r in years.get(1900, [])] != [11, 12]:
        raise ValueError("1900 boundary must contain only lunar months 11 and 12")
    for year in range(1901, 2101):
        items = years.get(year, [])
        if len(items) not in (12, 13):
            raise ValueError(f"Unexpected month count for lunar year {year}: {len(items)}")
        regular = [int(r["month"]) for r in items if not r["is_leap_month"]]
        if regular != list(range(1, 13)):
            raise ValueError(f"Missing or unordered regular months in {year}")
        leaps = [r for r in items if r["is_leap_month"]]
        if len(leaps) > 1:
            raise ValueError(f"Multiple leap months in {year}")
        if leaps:
            leap_month = int(leaps[0]["month"])
            idx = items.index(leaps[0])
            if idx == 0 or int(items[idx - 1]["month"]) != leap_month or items[idx - 1]["is_leap_month"]:
                raise ValueError(f"Leap month is not in its correct sequence in {year}")
    if not rows or rows[0]["start"] > "1901-01-01" or rows[-1]["end"] < "2100-12-31":
        raise ValueError("Month table does not cover the complete 1901-2100 Gregorian range")


def render(source: dict, rows: list[dict]) -> str:
    compact = [
        [int(r["lunar_year"]), int(r["month"]), 1 if r["is_leap_month"] else 0,
         r["start"], int(r["days"])]
        for r in rows
    ]
    payload = json.dumps(compact, ensure_ascii=False, separators=(",", ":"))
    return f'''/**
 * 农历月数据 · 1901—2100（含 1900 年末衔接月份）
 * 仅保存每月初一公历日期与月长；初二至三十由日期偏移计算。
 * 闰月作为独立月份记录，保留相同月份号与 isLeap 标记。
 *
 * 上游版本：{source.get("version", "unknown")}（{source.get("released", "unknown")}）
 * {ATTRIBUTION}
 * 独立校验：香港天文台 1901—2100 公历与农历对照表。
 */
const LUNAR_CN = {{
  startYear: 1900,
  endYear: 2100,
  attribution: {json.dumps(ATTRIBUTION, ensure_ascii=False)},
  sourceVersion: {json.dumps(str(source.get("version", "unknown")))},
  months: {payload}
}};
'''


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    source, rows = load_rows(args.source)
    validate(rows)
    args.output.write_text(render(source, rows), encoding="utf-8")
    print(f"Wrote {len(rows)} lunar months to {args.output}")


if __name__ == "__main__":
    main()
