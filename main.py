from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, field_validator

import database as db


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db()
    yield


app = FastAPI(title="GlowQueue", lifespan=lifespan)


class Service(BaseModel):
    id: int
    name: str
    minutes: int
    price: int


class TokenRequest(BaseModel):
    client_name: str
    service_id: int

    @field_validator("client_name")
    @classmethod
    def clean_name(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Please enter your name.")
        if len(value) > 60:
            raise ValueError("Name must be 60 characters or fewer.")
        return value


class TokenResponse(BaseModel):
    token: int
    wait_minutes: int


class QueueItem(BaseModel):
    token: int
    client_name: str
    service: str
    minutes: int


class DoneResponse(BaseModel):
    token: int
    status: str


@app.get("/services", response_model=list[Service])
def get_services():
    return db.list_services()


@app.post("/tokens", response_model=TokenResponse)
def post_token(body: TokenRequest):
    result = db.create_token(body.client_name, body.service_id)
    if result is None:
        raise HTTPException(status_code=404, detail="That service does not exist.")
    return result


@app.get("/queue", response_model=list[QueueItem])
def get_queue():
    return db.get_queue()


@app.patch("/tokens/{token_id}", response_model=DoneResponse)
def patch_token(token_id: int):
    try:
        return db.mark_done(token_id)
    except db.TokenNotFound:
        raise HTTPException(status_code=404, detail="That token does not exist.")
    except db.TokenAlreadyDone:
        raise HTTPException(status_code=400, detail="That token is already done.")


# Ye line hamesha sabse aakhir mein rahe
app.mount("/", StaticFiles(directory="static", html=True), name="static")