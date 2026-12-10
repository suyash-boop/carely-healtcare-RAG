from fastapi import APIRouter, Response, status

from app.modules.health import service
from app.modules.health.schemas import HealthResponse, LiveResponse

router = APIRouter(prefix="/health", tags=["health"])


@router.get(
    "",
    response_model=HealthResponse,
    name="get_health",
    summary="Check the API and everything it depends on",
    responses={503: {"model": HealthResponse, "description": "One or more checks failed"}},
)
async def get_health(response: Response) -> HealthResponse:
    health = await service.get_health()
    if health.status != "ok":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return health


@router.get("/live", response_model=LiveResponse, name="get_liveness", summary="Is the API up")
async def get_liveness() -> LiveResponse:
    return LiveResponse()
