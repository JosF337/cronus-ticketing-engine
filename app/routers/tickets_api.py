import os
import shutil
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form
from sqlalchemy.orm import Session
from sqlalchemy import or_
from .. import models, schemas, database, auth

router = APIRouter()

UPLOAD_DIR = "static/uploads"

# ==========================================
# 1. CORE TICKET CREATION
# ==========================================
@router.post("/", response_model=schemas.TicketOut)
async def create_ticket(
    target_dept_id: int = Form(...),
    issue_type: str = Form(...),
    title: str = Form(...),
    message: str = Form(...),
    file: Optional[UploadFile] = File(None),
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    # Word count validation
    if len(message.split()) > 250:
        raise HTTPException(status_code=400, detail="Message exceeds 250 words limit.")

    file_path = None
    if file:
        file.file.seek(0, 2)
        file_size = file.file.tell()
        file.file.seek(0)
        
        if file_size > 25 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="File too large. Max 25MB.")
            
        file_path = f"{UPLOAD_DIR}/{file.filename}"
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

    new_ticket = models.Ticket(
        creator_id=current_user.id,
        target_dept_id=target_dept_id,
        issue_type=issue_type,
        title=title,
        message=message,
        attachment_path=file_path
    )
    
    db.add(new_ticket)
    db.commit()
    db.refresh(new_ticket)
    
    # Log creation
    log = models.TicketLog(ticket_id=new_ticket.id, action_by=current_user.id, status_change="Created - Open")
    db.add(log)
    db.commit()
    
    return new_ticket

# ==========================================
# 2. RBAC VISIBILITY ENGINE (The Matrix)
# ==========================================
@router.get("/", response_model=List[schemas.TicketOut])
def get_tickets(
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    """
    Calculates who can see what based on Hierarchy, Department, and Admin Status.
    """
    user_dept = db.query(models.Department).filter(models.Department.id == current_user.dept_id).first()
    is_adm_exec = user_dept and user_dept.dept_code == "ADM"

    # 1. S.Admin OR ADM Executives (CEO/Board)
    if current_user.role == "S.Admin" or (current_user.role == "Admin" and is_adm_exec):
        return db.query(models.Ticket).all()
        
    # 2. Standard Admin (e.g. STR or R&D)
    if current_user.role == "Admin":
        dept_users = db.query(models.User.id).filter(models.User.dept_id == current_user.dept_id).all()
        dept_user_ids = [u[0] for u in dept_users]
        
        # Dynamically build conditions to prevent Empty List crashes
        conditions = [models.Ticket.target_dept_id == current_user.dept_id]
        if dept_user_ids:
            conditions.append(models.Ticket.creator_id.in_(dept_user_ids))
            
        return db.query(models.Ticket).filter(or_(*conditions)).all()

    # 3. Leaders & Standard
    subordinates = db.query(models.User.id).filter(models.User.reporting_to_id == current_user.id).all()
    sub_ids = [s[0] for s in subordinates]

    conditions = [
        models.Ticket.creator_id == current_user.id,
        models.Ticket.target_dept_id == current_user.dept_id
    ]
    if sub_ids:
        conditions.append(models.Ticket.creator_id.in_(sub_ids))

    return db.query(models.Ticket).filter(or_(*conditions)).all()

# ==========================================
# 3. CLAIMING & CLAIMER LOCKS
# ==========================================
@router.patch("/{ticket_id}/claim")
def claim_ticket(
    ticket_id: int, 
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found.")
        
    # Security: Can only claim tickets assigned to YOUR department
    if ticket.target_dept_id != current_user.dept_id and current_user.role != "S.Admin":
        raise HTTPException(status_code=403, detail="You can only claim tickets assigned to your department.")

    if ticket.handler_id:
        raise HTTPException(status_code=400, detail="Ticket is already claimed.")

    ticket.handler_id = current_user.id
    ticket.status = "In-Progress"
    
    log = models.TicketLog(ticket_id=ticket.id, action_by=current_user.id, status_change="Claimed - In-Progress")
    db.add(log)
    db.commit()
    return {"status": "Claimed successfully."}

# ==========================================
# 4. ADMINISTRATIVE OVERRIDE (Release Claim)
# ==========================================
@router.patch("/{ticket_id}/release-claim")
def release_ticket_claim(
    ticket_id: int, 
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    """
    Prevents workflow stall. Admins can un-assign a ticket if the handler is on leave.
    """
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    # Only S.Admin or the Dept Admin can override claims
    if current_user.role not in ["S.Admin", "Admin"]:
        raise HTTPException(status_code=403, detail="Only Admins can release claims.")

    ticket.handler_id = None
    ticket.status = "Open"
    
    log = models.TicketLog(ticket_id=ticket.id, action_by=current_user.id, status_change="Admin Override - Claim Released")
    db.add(log)
    db.commit()
    return {"status": "Claim released. Ticket is back in the Open pool."}

# ==========================================
# 5. STATUS UPDATES & MODIFICATIONS
# ==========================================
@router.patch("/{ticket_id}/status", response_model=schemas.TicketOut)
def update_ticket_status(
    ticket_id: int, 
    update_data: schemas.TicketUpdate, 
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    # Star Toggle Logic (Anyone with visibility can star a ticket for themselves)
    if update_data.is_starred is not None:
        ticket.is_starred = update_data.is_starred

    # Status Update Logic
    if update_data.status:
        # Security: Manager Preview Read-Only Lock
        if ticket.target_dept_id != current_user.dept_id and current_user.role != "S.Admin":
            raise HTTPException(status_code=403, detail="Read-Only Preview: You cannot modify tickets assigned to other departments.")

        # Security: Claimer Lock
        if ticket.handler_id and ticket.handler_id != current_user.id and current_user.role != "S.Admin":
            raise HTTPException(status_code=403, detail="Claimer Lock: Only the assigned handler can update this ticket.")
            
        old_status = ticket.status
        ticket.status = update_data.status
        
        log = models.TicketLog(ticket_id=ticket.id, action_by=current_user.id, status_change=f"{old_status} -> {ticket.status}")
        db.add(log)

    db.commit()
    db.refresh(ticket)
    return ticket

# ==========================================
# 6. COMMENT SYSTEM
# ==========================================
@router.post("/{ticket_id}/comments", response_model=schemas.CommentOut)
def add_ticket_comment(
    ticket_id: int, 
    comment_data: schemas.CommentCreate, 
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found.")
        
    # STRICT SECURITY: Only the assigned handler can add updates
    if ticket.handler_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the assigned handler can post updates.")

    new_comment = models.TicketComment(
        ticket_id=ticket.id,
        user_id=current_user.id,
        message=comment_data.message
    )
    
    db.add(new_comment)
    db.commit()
    db.refresh(new_comment)
    return new_comment
# ==========================================
# 7. MANAGER ENDORSEMENT
# ==========================================
@router.patch("/{ticket_id}/manager-approval", response_model=schemas.TicketOut)
def update_manager_approval(
    ticket_id: int, 
    approval_data: schemas.TicketManagerApproval, 
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    ticket = db.query(models.Ticket).filter(models.Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    creator = db.query(models.User).filter(models.User.id == ticket.creator_id).first()
    
    # STRICT SECURITY: Who is legally allowed to endorse this?
    can_endorse = False
    
    if current_user.role == "S.Admin":
        can_endorse = True  # Supreme Admin can override
    elif creator:
        # Rule 1: Immediate Superior (The person the creator reports directly to)
        if creator.reporting_to_id == current_user.id:
            can_endorse = True
        # Rule 2: A Leader or Admin inside the EXACT SAME department as the creator
        elif current_user.dept_id == creator.dept_id and current_user.role in ["Leader", "Admin"]:
            can_endorse = True
            
    # The Firewall Block
    if not can_endorse:
        raise HTTPException(status_code=403, detail="Unauthorized: Only the sender's direct leadership can endorse this request.")

    ticket.manager_approval = approval_data.manager_approval
    ticket.manager_approver_id = current_user.id
    
    log = models.TicketLog(ticket_id=ticket.id, action_by=current_user.id, status_change=f"Manager Endorsement: {approval_data.manager_approval}")
    db.add(log)

    db.commit()
    db.refresh(ticket)
    return ticket

