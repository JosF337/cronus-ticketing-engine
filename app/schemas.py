from pydantic import BaseModel, EmailStr, Field, field_validator, ConfigDict
from typing import Optional, List
from datetime import datetime

# --- Department Schemas ---
class DepartmentBase(BaseModel):
    dept_code: str
    dept_name: str

class DepartmentCreate(DepartmentBase):
    pass

class DepartmentOut(DepartmentBase):
    id: int
    model_config = ConfigDict(from_attributes=True)

# --- PHASE 2: Category Schemas ---
class TicketCategoryBase(BaseModel):
    name: str
    dept_id: int
    approval_distance: int = 1

class TicketCategoryCreate(TicketCategoryBase):
    pass

class TicketCategoryUpdate(BaseModel):
    is_active: bool

class TicketCategoryOut(TicketCategoryBase):
    id: int
    is_active: bool
    model_config = ConfigDict(from_attributes=True)

# --- User Schemas ---
class UserBase(BaseModel):
    empid: int
    name: str
    email: Optional[EmailStr] = None
    role: str = "Standard"
    dept_id: Optional[int] = None
    tier: int = 1 # PHASE 2: Replaces job-title hardcoding for approval routing

class UserCreate(UserBase):
    password: str
    reporting_to_id: Optional[int] = None

class UserOut(UserBase):
    id: int
    reporting_to_id: Optional[int] = None
    status: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

class UserMinimal(BaseModel):
    empid: int
    name: str
    dept_id: Optional[int] = None  # V2.3: Required for Sender Dept mapping
    role: Optional[str] = None     # V2.3: Required for S.Admin identification
    model_config = ConfigDict(from_attributes=True)
    
# --- Token & Security Schemas ---
class Token(BaseModel):
    access_token: str
    token_type: str

class TokenData(BaseModel):
    empid: Optional[str] = None
    role: Optional[str] = None

class PasswordReset(BaseModel):
    new_password: str

# --- Comment Schemas ---
class CommentCreate(BaseModel):
    message: str

class CommentOut(BaseModel):
    id: int
    message: str
    timestamp: datetime
    author: Optional[UserMinimal] = None 
    model_config = ConfigDict(from_attributes=True)

# --- PHASE 2: Impact Tracker Schema ---
class ImpactOut(BaseModel):
    id: int
    user_id: int
    timestamp: datetime
    model_config = ConfigDict(from_attributes=True)

# --- Ticket Schemas ---
class TicketBase(BaseModel):
    target_dept_id: int
    category_id: int # PHASE 2: Replaced issue_type
    title: str = Field(..., max_length=150)
    message: str = Field(..., max_length=2000) 
    priority: int = 3

class TicketCreate(TicketBase):
    is_privatized: bool = False
    
    @field_validator('message')
    @classmethod
    def limit_words(cls, v: str) -> str:
        if len(v.split()) > 250:
            raise ValueError('Message must not exceed 250 words.')
        return v

class TicketEditPayload(BaseModel):
    title: str
    message: str
    priority: int

class TicketStatusUpdate(BaseModel):
    status: Optional[str] = None
    sub_status: Optional[str] = None
    is_starred: Optional[bool] = None

class TicketManagerApproval(BaseModel):
    manager_approval: str

class TicketOut(TicketBase):
    id: int
    creator_id: int
    handler_id: Optional[int] = None
    attachment_path: Optional[str] = None
    status: str
    is_starred: bool
    created_at: datetime

    priority: int
    sub_status: Optional[str] = None

    is_privatized: bool
    is_public_alert: bool # PHASE 2: Global Broadcast Flag
    release_time: Optional[datetime] = None

    manager_approval: Optional[str] = "Pending"
    manager_approver_id: Optional[int] = None
    
    # Relationships
    category: Optional[TicketCategoryOut] = None # PHASE 2: Replaces raw string
    manager_approver: Optional[UserMinimal] = None
    creator: Optional[UserMinimal] = None
    handler: Optional[UserMinimal] = None
    comments: List[CommentOut] = []
    impacts: List[ImpactOut] = [] # PHASE 2: "Report as Affected" data
    
    model_config = ConfigDict(from_attributes=True)

# --- ENTERPRISE UPGRADE: Pagination Schema ---
class PaginatedTickets(BaseModel):
    total_count: int
    page: int
    limit: int
    tickets: List[TicketOut]

class TicketLogOut(BaseModel):
    id: int
    ticket_id: int
    action_by: int
    status_change: str
    timestamp: datetime
    model_config = ConfigDict(from_attributes=True)

# --- V2.3 ESCALATION SCHEMA ---
class BroadcastEscalation(BaseModel):
    title: str
    message: str