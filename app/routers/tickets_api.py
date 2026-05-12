import os
import shutil
import uuid
from datetime import datetime, timedelta
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form, Query
from sqlalchemy.orm import Session, aliased
from sqlalchemy import or_, and_, desc, asc, text
from .. import models, schemas, database, auth

router = APIRouter()

# ==========================================
# 1. CATEGORY CONTROL MATRIX (Admin Only)
# ==========================================
@router.post("/categories", response_model=schemas.TicketCategoryOut)
def create_category(
    payload: schemas.TicketCategoryCreate, 
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    if current_user.role not in ["Admin", "S.Admin"]: 
        raise HTTPException(status_code=403, detail="Only Admins can configure routing categories.")
    
    # Dept Admins can only create categories for their own department
    if current_user.role == "Admin" and payload.dept_id != current_user.dept_id:
        raise HTTPException(status_code=403, detail="You can only assign categories to your own department.")

    new_cat = models.TicketCategory(**payload.model_dump())
    db.add(new_cat)
    db.commit()
    db.refresh(new_cat)
    return new_cat

@router.patch("/categories/{category_id}", response_model=schemas.TicketCategoryOut)
def toggle_category(
    category_id: int, 
    payload: schemas.TicketCategoryUpdate,
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    category = db.query(models.TicketCategory).filter(models.TicketCategory.id == category_id).first()
    if not category: raise HTTPException(status_code=404, detail="Category not found.")
    
    if current_user.role not in ["Admin", "S.Admin"] or (current_user.role == "Admin" and category.dept_id != current_user.dept_id):
        raise HTTPException(status_code=403, detail="Unauthorized to modify this category.")

    # Soft-Delete logic
    category.is_active = payload.is_active
    db.commit()
    db.refresh(category)
    return category

@router.get("/categories", response_model=List[schemas.TicketCategoryOut])
def get_active_categories(db: Session = Depends(database.get_db)):
    return db.query(models.TicketCategory).filter(models.TicketCategory.is_active == True).all()

# ==========================================
# 2. CORE TICKET CREATION & DISTANCE ROUTING
# ==========================================
@router.post("/", response_model=schemas.TicketOut)
def create_ticket(
    category_id: int = Form(...),
    title: str = Form(...),
    message: str = Form(...),
    priority: int = Form(3),  
    is_privatized: bool = Form(False),
    file: UploadFile = File(None),
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    if len(message.split()) > 250:
        raise HTTPException(status_code=400, detail="Message exceeds 250 words.")

    category = db.query(models.TicketCategory).filter(models.TicketCategory.id == category_id).first()
    if not category or not category.is_active:
        raise HTTPException(status_code=400, detail="Invalid or inactive category.")

    # File Handling
    file_url = None
    if file:
        file_ext = file.filename.split(".")[-1]
        file_name = f"{uuid.uuid4()}.{file_ext}"
        file_path = f"static/uploads/{file_name}"
        os.makedirs(os.path.dirname(file_path), exist_ok=True) 
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        file_url = file_path

    # --- THE DISTANCE-BASED ALGORITHM ---
    distance = category.approval_distance
    assigned_approver_id = None
    auto_approval_status = "Pending"

    if distance == 0 or current_user.role == "S.Admin":
        auto_approval_status = "Approved"
    else:
        current_chain_user = current_user
        steps_taken = 0
        visited_ids = set() # Safety Break for Infinite Loops
        
        while steps_taken < distance:
            if current_chain_user.id in visited_ids:
                break # Loop detected, break and trigger failsafe
            visited_ids.add(current_chain_user.id)
            
            if current_chain_user.reporting_to_id is None:
                break # Reached the CEO/Top. Break and trigger failsafe.
                
            current_chain_user = db.query(models.User).filter(models.User.id == current_chain_user.reporting_to_id).first()
            if not current_chain_user:
                break # Database edge-case failsafe
            
            steps_taken += 1

        if steps_taken < distance:
            # TOP-OUT FAILSAFE: Route to Target Department Admin
            target_admin = db.query(models.User).filter(
                models.User.dept_id == category.dept_id,
                models.User.role == "Admin"
            ).first()
            assigned_approver_id = target_admin.id if target_admin else None 
        else:
            assigned_approver_id = current_chain_user.id

    new_ticket = models.Ticket(
        target_dept_id=category.dept_id, # Derived strictly from Category
        category_id=category.id,
        title=title,
        message=message,
        priority=priority,
        is_privatized=is_privatized,
        release_time=datetime.utcnow() + timedelta(minutes=3), # 3-Minute Absolute Buffer Lock
        creator_id=current_user.id,
        status="Draft", # Starts in Draft state
        manager_approval=auto_approval_status,
        manager_approver_id=assigned_approver_id, # Pre-assigns the target approver
        attachment_path=file_url
    )

    db.add(new_ticket)
    db.commit()
    db.refresh(new_ticket)
    
    log = models.TicketLog(ticket_id=new_ticket.id, action_by=current_user.id, status_change="Signal Transmitted (Draft)")
    db.add(log)
    db.commit()

    return new_ticket



# ==========================================
# 3. THE POLICY ENGINE & CTE FETCHING
# ==========================================
@router.get("/", response_model=schemas.PaginatedTickets)
def get_tickets(
    page: int = 1, 
    limit: int = 60, 
    tab: str = "active",
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    query = db.query(models.Ticket)
    now = datetime.utcnow()

    # --- THE POLICY ENGINE: 3-Minute Buffer Lock ---
    # Hide tickets in buffer unless you are the creator or the assigned manager
    query = query.filter(
        or_(
            models.Ticket.release_time <= now,
            models.Ticket.creator_id == current_user.id,
            models.Ticket.manager_approver_id == current_user.id
        )
    )

    # --- TAB ROUTING LOGIC ---
    if tab == "active":
        if current_user.role == "Standard":
            # Standards only see their own active tickets
            query = query.filter(models.Ticket.creator_id == current_user.id)
            
        elif current_user.role in ["Leader", "Admin", "S.Admin"]:
            # THE CTE RECURSIVE ORG-CHART QUERY
            raw_sql = text("""
                WITH RECURSIVE Subordinates AS (
                    SELECT id FROM users WHERE reporting_to_id = :mgr_id
                    UNION ALL
                    SELECT u.id FROM users u
                    INNER JOIN Subordinates s ON u.reporting_to_id = s.id
                )
                SELECT id FROM Subordinates;
            """)
            result = db.execute(raw_sql, {"mgr_id": current_user.id}).fetchall()
            subordinate_ids = [row[0] for row in result]
            
            if current_user.role in ["Admin", "S.Admin"]:
                # Admins see their department's tickets + their subordinates + their own
                query = query.filter(
                    or_(
                        models.Ticket.target_dept_id == current_user.dept_id,
                        models.Ticket.creator_id.in_(subordinate_ids),
                        models.Ticket.creator_id == current_user.id
                    )
                )
            else:
                # Leaders see their subordinates + their own
                query = query.filter(
                    or_(
                        models.Ticket.creator_id.in_(subordinate_ids),
                        models.Ticket.creator_id == current_user.id
                    )
                )

    elif tab == "alerts":
        # Global Broadcasts visibility
        query = query.filter(models.Ticket.is_public_alert == True)

    # Pagination Execution
    total_count = query.count()
    tickets = query.order_by(desc(models.Ticket.created_at)).offset((page - 1) * limit).limit(limit).all()
    
    return {"total_count": total_count, "page": page, "limit": limit, "tickets": tickets}



# ==========================================
# 4. TICKET ACTIONS & BUFFER CONTROLS
# ==========================================
@router.get("/{ticket_id}", response_model=schemas.TicketOut)
def get_ticket(
    ticket_id: int, 
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket: 
        raise HTTPException(status_code=404, detail="Ticket not found")
    return ticket

@router.put("/{ticket_id}", response_model=schemas.TicketOut)
def edit_ticket(
    ticket_id: int, 
    payload: schemas.TicketEditPayload, 
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket: 
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    # --- ANTI-EXPLOITATION BUFFER LOCK ---
    if datetime.utcnow() > ticket.release_time:
        raise HTTPException(status_code=403, detail="Buffer period expired. Modifications locked.")
    if ticket.creator_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the creator can edit this ticket.")
        
    ticket.title = payload.title
    ticket.message = payload.message
    ticket.priority = payload.priority
    
    # CRITICAL: We explicitly DO NOT update ticket.release_time here. 
    # This prevents users from resetting the 3-minute clock to hide tickets in Limbo.
    
    db.commit()
    db.refresh(ticket)
    return ticket

@router.patch("/{ticket_id}/status", response_model=schemas.TicketOut)
def update_ticket_status(
    ticket_id: int, 
    payload: schemas.TicketStatusUpdate, 
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket: 
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    # Abort Signal Logic (Only valid during buffer)
    if payload.status == "Aborted":
        if datetime.utcnow() > ticket.release_time or ticket.creator_id != current_user.id:
            raise HTTPException(status_code=403, detail="Cannot abort signal after it breaches the buffer.")

    # Apply Standard Updates
    if payload.status: ticket.status = payload.status
    if payload.sub_status is not None: ticket.sub_status = payload.sub_status
    if payload.is_starred is not None: ticket.is_starred = payload.is_starred
            
    db.commit()
    db.refresh(ticket)
    return ticket

# ==========================================
# 5. ENTERPRISE FEATURES: IMPACTS & COMMENTS
# ==========================================
@router.post("/{ticket_id}/impact", response_model=schemas.ImpactOut)
def report_impact(
    ticket_id: int, 
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket: 
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    existing_impact = db.query(models.ImpactTracker).filter_by(ticket_id=ticket.id, user_id=current_user.id).first()
    if existing_impact:
        raise HTTPException(status_code=400, detail="Impact already recorded.")
        
    new_impact = models.ImpactTracker(ticket_id=ticket.id, user_id=current_user.id)
    db.add(new_impact)
    
    # --- ACCOUNTABILITY LOGGING ---
    # Fulfills PRD requirement: Silently create an auto-resolved child ticket in the user's history
    child_ticket = models.Ticket(
        target_dept_id=ticket.target_dept_id,
        category_id=ticket.category_id,
        title=f"IMPACT LOG: {ticket.title}",
        message=f"User reported being impacted by Master Ticket #{ticket.id}",
        priority=ticket.priority,
        creator_id=current_user.id,
        status="Resolved",
        manager_approval="Approved"
    )
    db.add(child_ticket)
    
    db.commit()
    db.refresh(new_impact)
    return new_impact

@router.post("/{ticket_id}/comments", response_model=schemas.CommentOut)
def add_comment(
    ticket_id: int, 
    payload: schemas.CommentCreate, 
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket: 
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    comment = models.TicketComment(ticket_id=ticket_id, user_id=current_user.id, message=payload.message)
    db.add(comment)
    db.commit()
    db.refresh(comment)
    return comment