from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

from app.services.kdb import (
    KdbError,
    create_saved_query,
    delete_saved_query,
    endpoint_info,
    list_saved_queries,
    run_query,
)

router = APIRouter(prefix="/api/kdb", tags=["kdb"])


class RunRequest(BaseModel):
    query: str = Field(..., description="q expression to evaluate")
    json_result: bool = Field(
        True,
        description="Serialize with .j.j so the UI can render the result as a table",
    )


class SavedQueryRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    body: str = Field(..., min_length=1)


@router.get("/info")
def get_info():
    try:
        return endpoint_info()
    except KdbError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/run")
def run_kdb(body: RunRequest):
    if not body.query.strip():
        raise HTTPException(status_code=400, detail="Enter a q expression to run.")
    try:
        return run_query(body.query, as_json=body.json_result)
    except KdbError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.get("/queries")
def get_saved_queries():
    try:
        return {"queries": list_saved_queries()}
    except KdbError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/queries", status_code=201)
def save_query(body: SavedQueryRequest):
    try:
        return create_saved_query(body.name, body.body)
    except KdbError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/queries/{query_id}", status_code=204)
def remove_saved_query(query_id: int):
    try:
        delete_saved_query(query_id)
    except KdbError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return Response(status_code=204)
