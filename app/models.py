from sqlalchemy import Column, Integer, String, Text, ForeignKey, TIMESTAMP, Boolean
from sqlalchemy.orm import relationship  # <-- ADD THIS IMPORT
from sqlalchemy.sql import func
import enum
from .database import Base

# --- Enums for strict data validation at the API level ---
class RoleEnum(str, enum.Enum):
    Standard = "Standard"
    Leader = "Leader"
    Admin = "Admin"
    S_Admin = "S.Admin"

class StatusEnum(str, enum.Enum):
    Active = "Active"
    InActive = "InActive"

class TicketStatusEnum(str, enum.Enum):
    Open = "Open"
    In_Progress = "In-Progress"
    Resolved = "Resolved"
    Rejected = "Rejected"

# --- Database Tables ---
class Department(Base):
    __tablename__ = "departments"
    
    id = Column(Integer, primary_key=True, index=True)
    dept_code = Column(String(20), unique=True, nullable=False)
    dept_name = Column(String(100), nullable=False)

class User(Base):
    __tablename__ = "users"
    
    id = Column(Integer, primary_key=True, index=True)
    empid = Column(Integer, unique=True, nullable=False)
    name = Column(String(100), nullable=False)
    dept_id = Column(Integer, ForeignKey("departments.id"))
    
    # FIX: Changed to String to prevent MySQL Enum truncation crashes
    role = Column(String(50), default="Standard")
    
    email = Column(String(100), unique=True)
    password = Column(String(255), nullable=False)
    reporting_to_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    
    # FIX: Changed to String
    status = Column(String(50), default="Active")
    created_at = Column(TIMESTAMP, server_default=func.now())

class Ticket(Base):
    __tablename__ = "tickets"
    
    id = Column(Integer, primary_key=True, index=True)
    creator_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    target_dept_id = Column(Integer, ForeignKey("departments.id"), nullable=False)
    handler_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    
    issue_type = Column(String(50), nullable=False)
    title = Column(String(150), nullable=False)
    message = Column(Text, nullable=False)
    attachment_path = Column(String(255), nullable=True)
    
    # FIX: Changed to String
    status = Column(String(50), default="Open")
    is_starred = Column(Boolean, default=False)
    created_at = Column(TIMESTAMP, server_default=func.now())

    manager_approval = Column(String(50), default="Pending")
    manager_approver_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    manager_approver = relationship("User", foreign_keys=[manager_approver_id])
    
    # --- RELATIONSHIPS ---
    creator = relationship("User", foreign_keys=[creator_id])
    handler = relationship("User", foreign_keys=[handler_id])
    comments = relationship("TicketComment", cascade="all, delete-orphan")
    
    

class TicketLog(Base):
    __tablename__ = "ticket_logs"
    
    id = Column(Integer, primary_key=True, index=True)
    ticket_id = Column(Integer, ForeignKey("tickets.id", ondelete="CASCADE"), nullable=False)
    action_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    status_change = Column(String(100), nullable=False)
    timestamp = Column(TIMESTAMP, server_default=func.now())

class AuditLog(Base):
    __tablename__ = "audit_logs"
    
    id = Column(Integer, primary_key=True, index=True)
    admin_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    action_type = Column(String(50), nullable=False) # e.g., "USER_UPDATE", "TICKET_REASSIGN"
    description = Column(String(255), nullable=False)
    target_empid = Column(Integer, nullable=True) # Who was affected
    timestamp = Column(TIMESTAMP, server_default=func.now())

class TicketComment(Base):
    __tablename__ = "ticket_comments"
    
    id = Column(Integer, primary_key=True, index=True)
    ticket_id = Column(Integer, ForeignKey("tickets.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    message = Column(Text, nullable=False)
    timestamp = Column(TIMESTAMP, server_default=func.now())

    # Relationship to fetch the author's name automatically
    author = relationship("User", foreign_keys=[user_id])

