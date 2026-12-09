from typing import Any, List, Optional

from pydantic import BaseModel, ConfigDict, Field


class ElectricityData(BaseModel):
    """Field names are kept from the original API so existing callers keep working."""
    model_config = ConfigDict(extra="ignore", json_schema_extra={"example": {
        "homeType": "Apartment", "carpetArea_sqft": 900.0, "monthly_unitsUsed_kwh": 300.0,
        "monthly_solarUsed_kwh": 0.0}})
    homeType: str = Field(min_length=1, max_length=40)
    carpetArea_sqft: float = Field(gt=0, le=100_000)
    monthly_unitsUsed_kwh: float = Field(ge=0, le=100_000)
    monthly_solarUsed_kwh: float = Field(default=0.0, ge=0, le=100_000)
    previous_net_units: Optional[float] = Field(default=None, ge=0, le=100_000)
    previous_billing_month: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}$")
    history_units: List[float] = Field(default_factory=list, max_length=36)


class TravelData(BaseModel):
    model_config = ConfigDict(extra="ignore")
    vehicle_type: str = Field(min_length=1, max_length=40)
    kmCovered: float = Field(gt=0, le=10_000)


class SolarData(BaseModel):
    units_generated_kwh: float = Field(gt=0, le=100_000)


class BillValues(BaseModel):
    model_config = ConfigDict(extra="ignore")
    customer_id: Optional[str] = None
    units_consumed: Optional[Any] = None
    previous_reading: Optional[Any] = None
    current_reading: Optional[Any] = None
    period_start: Optional[str] = None
    period_end: Optional[str] = None
    billing_month: Optional[str] = None
    carpet_area: Optional[Any] = None
    home_type: Optional[str] = None
    solar_used: Optional[Any] = None


class HistoryPoint(BaseModel):
    billing_month: str = Field(pattern=r"^\d{4}-\d{2}$")
    units: float = Field(ge=0, le=1_000_000)


class AnomalyRequest(BaseModel):
    history: List[HistoryPoint] = Field(max_length=60)
    current: HistoryPoint
