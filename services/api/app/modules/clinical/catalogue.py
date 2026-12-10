"""Fixed lists doctors pick from: lab tests with typical adult ranges, and prescription
choices. Frequencies use the same words as the patient's own medicine list, so the home
dose tracker understands both."""

from dataclasses import dataclass


@dataclass(frozen=True)
class LabTest:
    code: str
    name: str
    group: str
    unit: str
    low: float | None
    high: float | None


LAB_TESTS: tuple[LabTest, ...] = (
    LabTest("hba1c", "HbA1c", "Diabetes", "%", 4.0, 5.6),
    LabTest("fbs", "Fasting blood sugar", "Diabetes", "mg/dL", 70, 99),
    LabTest("ppbs", "Blood sugar after meals", "Diabetes", "mg/dL", 70, 140),
    LabTest("hb", "Haemoglobin", "Blood count", "g/dL", 12.0, 16.0),
    LabTest("wbc", "White cell count", "Blood count", "thousand/µL", 4.0, 11.0),
    LabTest("platelets", "Platelet count", "Blood count", "thousand/µL", 150, 450),
    LabTest("ldl", "LDL cholesterol", "Heart", "mg/dL", None, 100),
    LabTest("hdl", "HDL cholesterol", "Heart", "mg/dL", 40, None),
    LabTest("tg", "Triglycerides", "Heart", "mg/dL", None, 150),
    LabTest("creatinine", "Creatinine", "Kidney and liver", "mg/dL", 0.6, 1.2),
    LabTest("alt", "ALT (SGPT)", "Kidney and liver", "U/L", 7, 56),
    LabTest("tsh", "TSH", "Thyroid", "mIU/L", 0.4, 4.0),
    LabTest("vitd", "Vitamin D", "Vitamins", "ng/mL", 30, 100),
    LabTest("b12", "Vitamin B12", "Vitamins", "pg/mL", 200, 900),
    LabTest("crp", "CRP", "Infection", "mg/L", None, 5),
)

LAB_TESTS_BY_CODE = {t.code: t for t in LAB_TESTS}


def flag_for(test: LabTest, value: float) -> str:
    if test.low is not None and value < test.low:
        return "low"
    if test.high is not None and value > test.high:
        return "high"
    return "normal"


FREQUENCIES = ("Once a day", "Twice a day", "Three times a day", "When needed")
