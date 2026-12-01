"""이전 파이썬판(v6) 세금 계산 함수에 같은 입력 20개를 넣어 결과를 골든 파일로 저장한다(읽기 전용 실행).
실행: PYTHONDONTWRITEBYTECODE=1 C:/dev/dundeun-pension/.venv/Scripts/python.exe scripts/golden_v6.py
"""
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True  # v6 폴더에 __pycache__를 만들지 않는다
V6 = Path(r"C:\dev\dundeun-pension")
sys.path.insert(0, str(V6))

from core import tax_rules as tr  # noqa: E402
from core.health_ins import judge  # noqa: E402
from core.payout_planner import taxable_pension_tax  # noqa: E402
from core.pension_tax import withdrawal_limit  # noqa: E402

cases = []
for age in (55, 69, 70, 79, 80):
    cases.append({"fn": "pensionTaxRate", "args": [age], "v6": tr.pension_tax_rate(age)})
for year in (1, 10, 11, 21):
    cases.append({"fn": "retireTaxPayRatio", "args": [year], "v6": tr.retire_tax_ratio(year)})
for base in (10_000_000, 60_000_000):
    cases.append({"fn": "incomeTax", "args": [base], "v6": tr.income_tax(base)})
for amount in (5_000_000, 20_000_000):
    cases.append({"fn": "pensionIncomeDeduction", "args": [amount], "v6": tr.pension_income_deduction(amount)})
for total, age, other in ((15_000_000, 62, 0), (15_000_001, 62, 0), (30_000_000, 66, 20_000_000), (40_000_000, 72, 0)):
    r = taxable_pension_tax(total, age, other)
    cases.append({"fn": "privatePensionTax", "args": [total, age, other], "v6": r["tax"], "method": r["method"]})
for bal, year in ((300_000_000, 1), (300_000_000, 10)):
    cases.append({"fn": "withdrawalLimit", "args": [bal, year], "v6": withdrawal_limit(bal, year)})
j = judge({"public_pension_annual": 25_000_000}, 0.0, 12_000_000)
cases.append({"fn": "judgeHealth", "args": [25_000_000, 0, 0, 12_000_000], "v6": j["premium_annual"], "keeps": j["keeps"]})
assert len(cases) == 20, len(cases)
out = Path(__file__).resolve().parents[1] / "tests" / "unit" / "fixtures" / "golden_v6.json"
out.write_text(json.dumps({"source": "C:/dev/dundeun-pension core (v6.2, data/tax_rules.json)", "cases": cases}, ensure_ascii=False, indent=1), encoding="utf-8")
print(f"{len(cases)}개 저장: {out}")
