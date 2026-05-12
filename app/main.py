import os
from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates

from . import models
from .database import engine

# STRICT IMPORTS: If any of these are missing, the server will crash loudly (which is what we want!)
from .routers import auth_api, tickets_api, users_api

# Failsafe: Ensures tables exist just in case the SQL script missed anything
models.Base.metadata.create_all(bind=engine)

app = FastAPI(title="Cronus Ticketing System v2")

# Ensure required directories exist when the server starts
os.makedirs("static/css", exist_ok=True)
os.makedirs("static/js", exist_ok=True)
os.makedirs("static/uploads", exist_ok=True)

# Mount static files (CSS, JS, and the 25MB Ticket Attachments)
app.mount("/static", StaticFiles(directory="static"), name="static")

# Setup the Jinja2 template engine for the UI
templates = Jinja2Templates(directory="templates")

# ==========================================
# REGISTER API ROUTERS (Phase 2 Architecture)
# ==========================================
app.include_router(auth_api.router, prefix="/api/auth", tags=["Authentication"])
app.include_router(tickets_api.router, prefix="/api/tickets", tags=["Tickets"])
app.include_router(users_api.router, prefix="/api/users", tags=["User Management"])

# ==========================================
# USER INTERFACE (UI) ROUTES
# ==========================================
@app.get("/", response_class=HTMLResponse)
async def root_page(request: Request):
    return templates.TemplateResponse(request=request, name="login.html", context={"request": request})

@app.get("/login", response_class=HTMLResponse)
async def login_page(request: Request):
    return templates.TemplateResponse(request=request, name="login.html", context={"request": request})

@app.get("/dashboard", response_class=HTMLResponse)
async def dashboard_page(request: Request):
    return templates.TemplateResponse(request=request, name="dashboard.html", context={"request": request})

# System Health Check
@app.get("/api/status")
def read_status():
    return {"status": "Cronus Ticketing Engine v2 is Online and Routing."}