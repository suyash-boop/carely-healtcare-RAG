from fastapi import APIRouter, Response, status

from app.modules.account import service
from app.modules.account.schemas import CloseIn, Preferences, PreferencesIn
from app.modules.identity.deps import CurrentUser, DbSession

router = APIRouter(prefix="/me", tags=["account"])


@router.get("/preferences", response_model=Preferences, name="get_preferences")
async def get_preferences(user: CurrentUser) -> Preferences:
    return service.preferences(user)


@router.patch("/preferences", response_model=Preferences, name="save_preferences")
async def save_preferences(
    data: PreferencesIn, user: CurrentUser, session: DbSession
) -> Preferences:
    return await service.save_preferences(session, user, data)


@router.get("/export", name="export_my_data", summary="A copy of everything the app holds")
async def export(user: CurrentUser, session: DbSession) -> dict:
    return await service.export(session, user)


@router.post("/close", status_code=status.HTTP_204_NO_CONTENT, name="close_account")
async def close(data: CloseIn, user: CurrentUser, session: DbSession) -> Response:
    await service.close(session, user, data.confirm)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
