"""Rebuilds people.xlsx. Needs openpyxl."""
from datetime import date, datetime
from pathlib import Path
from openpyxl import Workbook

book = Workbook()
sheet = book.active
sheet.title = "People"
sheet["A1"] = "Customer export"
sheet.append([])
for column, name in enumerate(["Full name", "Email", "Birth date", "Salary", "Plan"], 1):
    sheet.cell(3, column, name)
rows = [
    (4, ["Ana <Kovač> & co", "ana@x.ba", date(1990, 12, 25), 1.234, "Pro"]),
    (5, ["Ivo", "ivo@x.ba", datetime(2024, 2, 29, 13, 30), 1250.5, None]),
    (7, ["Mia", "mia@x.ba", None, 0.1 + 0.2, None]),
]
for number, values in rows:
    for column, value in enumerate(values, 1):
        if value is not None:
            sheet.cell(number, column, value)
other = book.create_sheet("Other")
other.append(["email"])
other.append(["x@x.ba"])
book.create_sheet("Secret").sheet_state = "hidden"
book.save(Path(__file__).with_name("people.xlsx"))
