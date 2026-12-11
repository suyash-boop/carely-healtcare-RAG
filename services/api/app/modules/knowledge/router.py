import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile, status

from app.modules.identity.deps import CurrentUser, DbSession, require_role
from app.modules.identity.models import User
from app.modules.knowledge import service
from app.modules.knowledge.schemas import (
    EvalRunOut,
    EvalSetOut,
    KnowledgeDocumentOut,
    KnowledgeOverview,
    SearchIn,
    SearchOut,
)

AdminUser = Annotated[User, Depends(require_role("admin"))]

router = APIRouter(tags=["knowledge"])
admin_router = APIRouter(prefix="/admin/knowledge", tags=["knowledge admin"])


@router.post(
    "/knowledge/search",
    response_model=SearchOut,
    name="search_knowledge",
    summary="Hybrid search over the knowledge base the signed-in person may see, with sources",
)
async def search(body: SearchIn, user: CurrentUser, session: DbSession) -> SearchOut:
    return await service.search(session, user, body)


@admin_router.get("", response_model=KnowledgeOverview, name="knowledge_overview")
async def overview(_: AdminUser, session: DbSession) -> KnowledgeOverview:
    return await service.overview(session)


@admin_router.get(
    "/collections/{slug}/documents",
    response_model=list[KnowledgeDocumentOut],
    name="list_knowledge_documents",
)
async def documents(slug: str, _: AdminUser, session: DbSession) -> list[KnowledgeDocumentOut]:
    return await service.list_documents(session, slug)


@admin_router.post(
    "/collections/{slug}/documents",
    response_model=KnowledgeDocumentOut,
    status_code=status.HTTP_201_CREATED,
    name="upload_knowledge_document",
    summary="Upload a PDF, Markdown or text file; it becomes searchable once ingested",
)
async def upload(
    slug: str,
    user: AdminUser,
    session: DbSession,
    file: Annotated[UploadFile, File()],
    title: Annotated[str | None, Form()] = None,
) -> KnowledgeDocumentOut:
    return await service.upload(session, user, file, slug, title)


@admin_router.get(
    "/documents/{document_id}", response_model=KnowledgeDocumentOut, name="get_knowledge_document"
)
async def document(
    document_id: uuid.UUID, _: AdminUser, session: DbSession
) -> KnowledgeDocumentOut:
    return await service.get_document(session, document_id)


@admin_router.post(
    "/documents/{document_id}/reingest",
    response_model=KnowledgeDocumentOut,
    name="reingest_knowledge_document",
)
async def reingest(
    document_id: uuid.UUID, _: AdminUser, session: DbSession
) -> KnowledgeDocumentOut:
    return await service.reingest(session, document_id)


@admin_router.delete(
    "/documents/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    name="delete_knowledge_document",
)
async def delete(document_id: uuid.UUID, _: AdminUser, session: DbSession) -> Response:
    await service.delete_document(session, document_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@admin_router.get("/evaluations", response_model=list[EvalSetOut], name="list_evaluations")
async def evaluations(_: AdminUser, session: DbSession) -> list[EvalSetOut]:
    return await service.eval_sets(session)


@admin_router.post(
    "/evaluations/{set_id}/runs",
    response_model=EvalRunOut,
    status_code=status.HTTP_202_ACCEPTED,
    name="start_evaluation",
)
async def start(set_id: uuid.UUID, _: AdminUser, session: DbSession) -> EvalRunOut:
    return await service.start_eval(session, set_id)


@admin_router.get("/runs/{run_id}", response_model=EvalRunOut, name="get_evaluation_run")
async def run(run_id: uuid.UUID, _: AdminUser, session: DbSession) -> EvalRunOut:
    return await service.get_run(session, run_id)
