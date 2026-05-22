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

    category.is_active = payload.is_active
    db.commit()
    db.refresh(category)
    return category

@router.get("/categories", response_model=List[schemas.TicketCategoryOut])
def get_active_categories(db: Session = Depends(database.get_db)):
    return db.query(models.TicketCategory).filter(models.TicketCategory.is_active == True).all()

# ==========================================
# 2. CORE TICKET CREATION & THE AUTHORITY CLIMBER
# ==========================================
@router.post("/", response_model=schemas.TicketOut)
def create_ticket(
    category_id: int = Form(...),
    title: str = Form(...),
    message: str = Form(...),
    priority: int = Form(3),  
    is_privatized: bool = Form(False),
    is_public_alert: bool = Form(False), # V2.3 ADDITION: The Broadcast Flag
    file: UploadFile = File(None),
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    if len(message.split()) > 250:
        raise HTTPException(status_code=400, detail="Message exceeds 250 words.")

    category = db.query(models.TicketCategory).filter(models.TicketCategory.id == category_id).first()
    if not category or not category.is_active:
        raise HTTPException(status_code=400, detail="Invalid or inactive category.")

    file_url = None
    if file:
        file_ext = file.filename.split(".")[-1]
        file_name = f"{uuid.uuid4()}.{file_ext}"
        file_path = f"static/uploads/{file_name}"
        os.makedirs(os.path.dirname(file_path), exist_ok=True) 
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        file_url = file_path

    assigned_approver_id = None
    auto_approval_status = "Pending"

    # --- THE BROADCAST ENGINE INTERCEPT (V2.3) ---
    if is_public_alert:
        if current_user.role not in ["Admin", "S.Admin"]:
            raise HTTPException(status_code=403, detail="Only Admins can issue Global Broadcasts.")
        # Broadcasts instantly bypass managerial endorsement
        auto_approval_status = "Approved"
        assigned_approver_id = current_user.id
    else:
        # --- THE AUTHORITY CLIMBER ALGORITHM (V2.1) ---
        distance = category.approval_distance
        
        # Rule 1: Executive Override
        if current_user.tier >= 4 or distance == 0:
            auto_approval_status = "Approved"
        else:
            # Rule 2: Distance Targeting
            target_tier = distance + 1  
            current_chain_user = current_user
            visited_ids = set() 
            
            # Rule 3: The Climb
            while current_chain_user.tier < target_tier:
                visited_ids.add(current_chain_user.id)
                
                if current_chain_user.reporting_to_id is None:
                    auto_approval_status = "Approved"
                    break
                    
                next_manager = db.query(models.User).filter(models.User.id == current_chain_user.reporting_to_id).first()
                
                if not next_manager or next_manager.id in visited_ids:
                    auto_approval_status = "Approved"
                    break
                    
                current_chain_user = next_manager

            if auto_approval_status == "Pending":
                assigned_approver_id = current_chain_user.id

    new_ticket = models.Ticket(
        target_dept_id=category.dept_id,
        category_id=category.id,
        title=title,
        message=message,
        priority=priority,
        is_privatized=is_privatized,
        is_public_alert=is_public_alert, # Save flag to DB
        release_time=datetime.utcnow() + timedelta(seconds=60),
        creator_id=current_user.id,
        status="Draft",
        manager_approval=auto_approval_status,
        manager_approver_id=assigned_approver_id,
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
# 3. THE FETCH ENGINE (Views & RBAC Filters)
# ==========================================
@router.get("/", response_model=schemas.PaginatedTickets)
def get_tickets(
    page: int = 1, 
    limit: int = 60, 
    tab: str = "active", 
    filter_state: str = "ALL", 
    scope: str = "my_signals", 
    sort_by: str = "date_desc",
    search: str = "",
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    now = datetime.utcnow()

    # --- BUGFIX 1: AUTO-STATE TRANSITION (Clear the Buffer Backlog) ---
    # Automatically upgrade expired Drafts to Open so the UI renders the action buttons
    expired_drafts = db.query(models.Ticket).filter(
        models.Ticket.status == "Draft", 
        models.Ticket.release_time <= now
    ).all()
    
    if expired_drafts:
        for draft in expired_drafts:
            draft.status = "Open"
        db.commit()

    query = db.query(models.Ticket)

    # --- THE POLICY ENGINE: 3-Minute Buffer Lock ---
    query = query.filter(
        or_(
            models.Ticket.release_time <= now,
            models.Ticket.creator_id == current_user.id
        )
    )

    # --- V2.2 SEARCH ENGINE ---
    if search:
        search_term = f"%{search}%"
        id_filter = models.Ticket.id == int(search) if search.isdigit() else text("1=0")
        query = query.filter(
            or_(
                models.Ticket.title.ilike(search_term),
                models.Ticket.message.ilike(search_term),
                id_filter
            )
        )

    # --- BUGFIX 2: THE HIERARCHY SCOPE (Liberated for Active & Archive) ---
    # The Recursive CTE is now applied to the Active Desk so Leaders get their Global View
    if current_user.role != "S.Admin" and tab in ["active", "archive"]:
        if scope == "direct_team":
            direct_subs = db.query(models.User.id).filter(models.User.reporting_to_id == current_user.id).all()
            sub_ids = [sub[0] for sub in direct_subs] + [current_user.id]
            query = query.filter(models.Ticket.creator_id.in_(sub_ids))
        elif scope == "full_downline":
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
            sub_ids = [row[0] for row in result] + [current_user.id]
            query = query.filter(models.Ticket.creator_id.in_(sub_ids))

    # --- TAB 1: ACTIVE DESK ---
    if tab == "active":
        query = query.filter(
            models.Ticket.status.not_in(["Resolved", "Aborted", "Rejected"]),
            models.Ticket.is_public_alert == False # BUGFIX 3: Ban Alerts from Active Desk
        )
        
        if current_user.role != "S.Admin":
            if scope == "my_signals":
                query = query.filter(
                    or_(
                        models.Ticket.target_dept_id == current_user.dept_id,
                        models.Ticket.creator_id == current_user.id,
                        models.Ticket.handler_id == current_user.id
                    )
                )
            if current_user.tier < 4:
                query = query.filter(
                    or_(
                        models.Ticket.is_privatized == False,
                        models.Ticket.creator_id == current_user.id
                    )
                )

        if filter_state == "OUTBOUND":
            query = query.filter(models.Ticket.creator_id == current_user.id)
        elif filter_state == "OPEN":
            query = query.filter(models.Ticket.status == "Open")
        elif filter_state == "IN_PROGRESS":
            query = query.filter(models.Ticket.status == "In-Progress")
        elif filter_state == "MY_CLAIMS":
            query = query.filter(models.Ticket.handler_id == current_user.id)

    # --- TAB 2: APPROVAL QUEUE ---
    elif tab == "approvals":
        query = query.filter(models.Ticket.manager_approver_id == current_user.id)
        if filter_state == "OPEN":
            query = query.filter(models.Ticket.manager_approval == "Pending")

    # --- TAB 3: SYSTEM ALERTS ---
    # --- TAB 3: SYSTEM ALERTS ---
    elif tab == "alerts":
        query = query.filter(
            models.Ticket.is_public_alert == True,
            models.Ticket.status.not_in(["Resolved", "Rejected", "Aborted"])
        )
    # --- TAB 4: THE ARCHIVE ---
    # --- TAB 4: THE ARCHIVE ---
    elif tab == "archive":
        query = query.filter(models.Ticket.status.in_(["Resolved", "Rejected", "Aborted"]))
        
        # FIX: Allow the user to see tickets they created AND tickets they handled
        if current_user.role != "S.Admin" and scope == "my_signals":
            query = query.filter(
                or_(
                    models.Ticket.creator_id == current_user.id,
                    models.Ticket.handler_id == current_user.id
                )
            )

    # --- V2.2 SORTING ENGINE EXECUTION ---
    if sort_by == "date_desc":
        query = query.order_by(desc(models.Ticket.created_at))
    elif sort_by == "date_asc":
        query = query.order_by(asc(models.Ticket.created_at))
    elif sort_by == "priority":
        query = query.order_by(asc(models.Ticket.priority), desc(models.Ticket.created_at))
    elif sort_by == "dept":
        query = query.order_by(asc(models.Ticket.target_dept_id), desc(models.Ticket.created_at))
    else:
        query = query.order_by(desc(models.Ticket.created_at))

    total_count = query.count()
    tickets = query.offset((page - 1) * limit).limit(limit).all()
    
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

# FIXED: Explicit /buffer path to prevent 405 routing collisions
@router.put("/{ticket_id}/buffer", response_model=schemas.TicketOut)
def edit_ticket_buffer(
    ticket_id: int, 
    payload: schemas.TicketEditPayload, 
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket: raise HTTPException(status_code=404, detail="Ticket not found")
    
    if datetime.utcnow() > ticket.release_time:
        raise HTTPException(status_code=403, detail="Buffer period expired. Modifications locked.")
    if ticket.creator_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the creator can edit this ticket.")
        
    ticket.title = payload.title
    ticket.message = payload.message
    ticket.priority = payload.priority
    # Clock remains un-reset to prevent limbo exploitation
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
    if not ticket: raise HTTPException(status_code=404, detail="Ticket not found")
    
    if payload.status == "Aborted":
        if datetime.utcnow() > ticket.release_time or ticket.creator_id != current_user.id:
            raise HTTPException(status_code=403, detail="Cannot abort signal after it breaches the buffer.")

    if payload.status: ticket.status = payload.status
    if payload.sub_status is not None: ticket.sub_status = payload.sub_status
    if payload.is_starred is not None: ticket.is_starred = payload.is_starred
            
    db.commit()
    db.refresh(ticket)
    return ticket

# ==========================================
# 5. NEW RBAC ACTIONS (Claim & Endorse)
# ==========================================
@router.patch("/{ticket_id}/claim", response_model=schemas.TicketOut)
def claim_ticket(
    ticket_id: int, 
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket: raise HTTPException(status_code=404, detail="Ticket not found")

    # Fulfillment Authority Check: Must be in target department or S.Admin
    if current_user.role != "S.Admin" and current_user.dept_id != ticket.target_dept_id:
        raise HTTPException(status_code=403, detail="You can only claim tickets assigned to your department.")

    if ticket.status == "Draft" or ticket.manager_approval == "Pending":
        raise HTTPException(status_code=400, detail="Ticket is not ready to be claimed.")

    ticket.handler_id = current_user.id
    ticket.status = "In-Progress"
    db.commit()
    db.refresh(ticket)
    return ticket

@router.patch("/{ticket_id}/endorse", response_model=schemas.TicketOut)
def endorse_ticket(
    ticket_id: int, 
    payload: dict, # Expects {"action": "approve" | "reject"}
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket: raise HTTPException(status_code=404, detail="Ticket not found")

    # Approval Authority Check
    if ticket.manager_approver_id != current_user.id and current_user.role != "S.Admin":
        raise HTTPException(status_code=403, detail="You are not the designated approver for this ticket.")

    action = payload.get("action")
    if action == "approve":
        ticket.manager_approval = "Approved"
        ticket.manager_approval_time = datetime.utcnow()
        ticket.status = "Open"
    elif action == "reject":
        ticket.manager_approval = "Rejected"
        ticket.status = "Rejected"
        ticket.sub_status = "Rejected by Management Chain"

    db.commit()
    db.refresh(ticket)
    return ticket

# ==========================================
# 6. ENTERPRISE FEATURES: IMPACTS & COMMENTS
# ==========================================
@router.post("/{ticket_id}/impact", response_model=schemas.ImpactOut)
def report_impact(
    ticket_id: int, 
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket: raise HTTPException(status_code=404, detail="Ticket not found")
    
    existing = db.query(models.ImpactTracker).filter_by(ticket_id=ticket.id, user_id=current_user.id).first()
    if existing: raise HTTPException(status_code=400, detail="Impact already recorded.")
        
    new_impact = models.ImpactTracker(ticket_id=ticket.id, user_id=current_user.id)
    db.add(new_impact)
    
# RISK MITIGATION: is_impact_log flag activated to protect analytics
    child_ticket = models.Ticket(
        target_dept_id=ticket.target_dept_id,
        category_id=ticket.category_id,
        title=f"IMPACT LOG: {ticket.title}",
        message=f"User reported being impacted by Master Ticket #{ticket.id}",
        priority=ticket.priority,
        creator_id=current_user.id,
        status="Resolved",
        manager_approval="Approved",
        is_impact_log=True  # <- This line is now active
    )
    db.add(child_ticket)
    
    db.commit()
    return new_impact

@router.post("/{ticket_id}/comments", response_model=schemas.CommentOut)
def add_comment(
    ticket_id: int, 
    payload: schemas.CommentCreate, 
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket: raise HTTPException(status_code=404, detail="Ticket not found")
    
    # --- SECURITY LOCK 1: State-Based Lock ---
    if ticket.status in ["Resolved", "Rejected", "Aborted"]:
        raise HTTPException(status_code=403, detail="Communication thread is locked for closed tickets.")
        
    # --- SECURITY LOCK 2: Role-Based Access Control ---
    if current_user.role not in ["Admin", "S.Admin"]:
        if current_user.id not in [ticket.creator_id, ticket.handler_id]:
            raise HTTPException(status_code=403, detail="Unauthorized to comment on this ticket.")
    
    comment = models.TicketComment(ticket_id=ticket_id, user_id=current_user.id, message=payload.message)
    db.add(comment)
    db.commit()
    db.refresh(comment)
    return comment


# ==========================================
# ESCALATION ENGINE (Option C: Clone & Subsume)
# ==========================================
@router.post("/{ticket_id}/escalate", response_model=schemas.TicketOut)
def escalate_to_broadcast(
    ticket_id: int, 
    payload: schemas.BroadcastEscalation, 
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    # 1. Verify Authority
    if current_user.role not in ["Admin", "S.Admin"]:
        raise HTTPException(status_code=403, detail="Only Admins can escalate to Broadcasts.")

    original_ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not original_ticket or original_ticket.is_public_alert:
        raise HTTPException(status_code=400, detail="Invalid ticket or already a broadcast.")

    # 2. The Clone: Create the new professional Broadcast Ticket
    broadcast = models.Ticket(
        target_dept_id=original_ticket.target_dept_id,
        category_id=original_ticket.category_id,
        title=f"[SYSTEM ALERT] {payload.title}",
        message=payload.message,
        priority=1,  # Force to Critical
        is_privatized=False,
        is_public_alert=True,
        creator_id=current_user.id,
        status="Open",
        manager_approval="Approved",
        attachment_path=original_ticket.attachment_path, # Inherit file
        release_time=datetime.utcnow() # <--- THE FIX: Instantly bypass the 3-min buffer
    )
    db.add(broadcast)
    db.flush() # Generate the new ID immediately so we can reference it

    # 3. The Subsume: Close the original panicked user's ticket
    original_ticket.status = "Resolved"
    original_ticket.sub_status = "Escalated to Broadcast"
    original_ticket.handler_id = current_user.id

    # 4. The Breadcrumb: Leave an automated system comment for the original user
    sys_comment = models.TicketComment(
        ticket_id=original_ticket.id,
        user_id=current_user.id,
        message=f"🛡️ SYSTEM ACTION: This issue has been verified and escalated to a Global Broadcast (Ref: ID-{broadcast.id}). Your individual ticket is now closed."
    )
    db.add(sys_comment)
    
    # Commit everything atomically
    db.commit()
    db.refresh(broadcast)
    
    return broadcast

