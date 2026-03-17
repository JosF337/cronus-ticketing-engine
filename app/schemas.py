from pydantic import BaseModel, EmailStr, Field, field_validator, ConfigDict
from typing import Optional, List
from datetime import datetime
from .models import RoleEnum, StatusEnum, TicketStatusEnum

# --- Department Schemas ---
class DepartmentBase(BaseModel):
    dept_code: str
    dept_name: str

class DepartmentCreate(DepartmentBase):
    pass

class DepartmentOut(DepartmentBase):
    id: int
    model_config = ConfigDict(from_attributes=True)

# --- User Schemas ---
class UserBase(BaseModel):
    empid: int
    name: str
    email: Optional[EmailStr] = None
    role: RoleEnum
    dept_id: Optional[int] = None

class UserCreate(UserBase):
    password: str
    reporting_to_id: Optional[int] = None

class UserOut(UserBase):
    id: int
    reporting_to_id: Optional[int] = None
    status: StatusEnum
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

class UserMinimal(BaseModel):
    empid: int
    name: str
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
    # FIX: Make author optional to prevent crashes from deleted users
    author: Optional[UserMinimal] = None 
    model_config = ConfigDict(from_attributes=True)

# --- Ticket Schemas ---
class TicketBase(BaseModel):
    target_dept_id: int
    issue_type: str = Field(..., max_length=50)
    title: str = Field(..., max_length=150)
    # Give enough character space for 250 words (approx 1500-2000 chars)
    message: str = Field(..., max_length=2000) 

class TicketCreate(TicketBase):
    # Enforcing the 250-word limit
    @field_validator('message')
    @classmethod
    def limit_words(cls, v: str) -> str:
        if len(v.split()) > 250:
            raise ValueError('Message must not exceed 250 words.')
        return v

class TicketUpdate(BaseModel):
    status: Optional[TicketStatusEnum] = None
    handler_id: Optional[int] = None
    is_starred: Optional[bool] = None

class TicketOut(TicketBase):
    id: int
    creator_id: int
    handler_id: Optional[int] = None
    attachment_path: Optional[str] = None
    status: str
    is_starred: bool
    created_at: datetime

    manager_approval: Optional[str] = "Pending"
    manager_approver_id: Optional[int] = None
    manager_approver: Optional[UserMinimal] = None
    
    # Relationships
    creator: Optional[UserMinimal] = None
    handler: Optional[UserMinimal] = None
    comments: List[CommentOut] = []
    
    model_config = ConfigDict(from_attributes=True)

# --- Ticket Log Schemas ---
class TicketLogOut(BaseModel):
    id: int
    ticket_id: int
    action_by: int
    status_change: str
    timestamp: datetime
    model_config = ConfigDict(from_attributes=True)

class TicketManagerApproval(BaseModel):
    manager_approval: str