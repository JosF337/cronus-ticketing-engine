from sqlalchemy import Column, Integer, String, Text, ForeignKey, Boolean, DateTime
from sqlalchemy.orm import relationship
from datetime import datetime
from .database import Base

class AuditLog(Base):
    __tablename__ = "audit_logs"
    id = Column(Integer, primary_key=True, index=True)
    admin_id = Column(Integer, ForeignKey("users.id"))
    action_type = Column(String(50), nullable=False)
    description = Column(String(255), nullable=False)
    target_empid = Column(Integer, nullable=True)
    timestamp = Column(DateTime, default=datetime.utcnow)

class Department(Base):
    __tablename__ = "departments"
    id = Column(Integer, primary_key=True, index=True)
    dept_code = Column(String(20), unique=True, index=True, nullable=False)
    dept_name = Column(String(100), nullable=False)
    
    users = relationship("User", back_populates="department")
    tickets = relationship("Ticket", back_populates="target_dept")
    categories = relationship("TicketCategory", back_populates="department")

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    empid = Column(Integer, unique=True, index=True, nullable=False)
    name = Column(String(100), nullable=False)
    dept_id = Column(Integer, ForeignKey("departments.id"), nullable=True)
    
    # Matching your ENUM structure
    role = Column(String(20), default="Standard") 
    email = Column(String(100), unique=True, nullable=True)
    password = Column(String(255), nullable=False)
    reporting_to_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    status = Column(String(20), default="Active")
    created_at = Column(DateTime, default=datetime.utcnow)
    
    # PHASE 2 ADDITION: The Tier System for Distance Routing
    tier = Column(Integer, default=1) 

    department = relationship("Department", back_populates="users")
    manager = relationship("User", remote_side=[id], backref="subordinates")

# ==========================================
# PHASE 2: NEW CATEGORY ENGINE TABLE
# ==========================================
class TicketCategory(Base):
    __tablename__ = "ticket_categories"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    dept_id = Column(Integer, ForeignKey("departments.id"), nullable=False)
    
    # Replaces static titles. How many steps up the ladder must this go?
    # 0 = Direct to Desk, 1 = Direct Manager, 2 = Manager's Manager, etc.
    approval_distance = Column(Integer, default=1, nullable=False) 
    
    is_active = Column(Boolean, default=True) # Soft-delete toggle

    department = relationship("Department", back_populates="categories")
    tickets = relationship("Ticket", back_populates="category")

class Ticket(Base):
    __tablename__ = "tickets"
    id = Column(Integer, primary_key=True, index=True)
    creator_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    target_dept_id = Column(Integer, ForeignKey("departments.id"), nullable=False)
    handler_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    
    # PHASE 2 CHANGE: Removed 'issue_type' string, added Foreign Key to Category
    category_id = Column(Integer, ForeignKey("ticket_categories.id"), nullable=True) 
    
    title = Column(String(150), nullable=False)
    message = Column(Text, nullable=False)
    attachment_path = Column(String(255), nullable=True)
    
    # PHASE 2 CHANGE: Expanded Status to include Draft and Aborted
    status = Column(String(50), default="Draft") 
    
    is_starred = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    manager_approval = Column(String(50), default="Pending") 
    manager_approver_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    
    priority = Column(Integer, default=3)
    sub_status = Column(String(100), nullable=True)
    
    # Visibility & Protocol Flags
    is_privatized = Column(Boolean, default=False) 
    is_public_alert = Column(Boolean, default=False) 
    
    # V2.2 ADDITIONS: Analytics and SLA isolation
    is_impact_log = Column(Boolean, default=False) 
    manager_approval_time = Column(DateTime, nullable=True)
    release_time = Column(DateTime, nullable=True)

    target_dept = relationship("Department", back_populates="tickets")
    category = relationship("TicketCategory", back_populates="tickets")
    creator = relationship("User", foreign_keys=[creator_id])
    handler = relationship("User", foreign_keys=[handler_id])
    manager_approver = relationship("User", foreign_keys=[manager_approver_id])
    comments = relationship("TicketComment", back_populates="ticket", cascade="all, delete-orphan")
    logs = relationship("TicketLog", back_populates="ticket", cascade="all, delete-orphan")
    impacts = relationship("ImpactTracker", back_populates="ticket", cascade="all, delete-orphan")

class TicketComment(Base):
    __tablename__ = "ticket_comments"
    id = Column(Integer, primary_key=True, index=True)
    ticket_id = Column(Integer, ForeignKey("tickets.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    message = Column(Text, nullable=False)
    timestamp = Column(DateTime, default=datetime.utcnow)

    ticket = relationship("Ticket", back_populates="comments")
    author = relationship("User")

class TicketLog(Base):
    __tablename__ = "ticket_logs"
    id = Column(Integer, primary_key=True, index=True)
    ticket_id = Column(Integer, ForeignKey("tickets.id"), nullable=False)
    action_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    status_change = Column(String(100), nullable=False)
    timestamp = Column(DateTime, default=datetime.utcnow)

    ticket = relationship("Ticket", back_populates="logs")
    user = relationship("User")

# ==========================================
# PHASE 2: NEW IMPACT TRACKER TABLE ("Me Too")
# ==========================================
class ImpactTracker(Base):
    __tablename__ = "impact_tracker"
    id = Column(Integer, primary_key=True, index=True)
    ticket_id = Column(Integer, ForeignKey("tickets.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    timestamp = Column(DateTime, default=datetime.utcnow)

    ticket = relationship("Ticket", back_populates="impacts")
    user = relationship("User")

    