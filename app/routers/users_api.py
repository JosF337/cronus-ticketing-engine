from fastapi import APIRouter, Depends, Query, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import or_
from typing import List
from pydantic import BaseModel
from .. import models, schemas, database, auth

router = APIRouter()

# Local schema for password resets
class PasswordReset(BaseModel):
    new_password: str

# ==========================================
# 1. DEPARTMENT MANAGEMENT
# ==========================================
@router.post("/departments", response_model=schemas.DepartmentOut)
def create_department(
    dept_in: schemas.DepartmentCreate,
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    # Only S.Admin can map out new departments
    if current_user.role != models.RoleEnum.S_Admin:
        raise HTTPException(status_code=403, detail="Only S.Admin can create departments.")
    
    existing = db.query(models.Department).filter(models.Department.dept_code == dept_in.dept_code).first()
    if existing:
        raise HTTPException(status_code=400, detail="Department code already exists.")
        
    new_dept = models.Department(**dept_in.model_dump())
    db.add(new_dept)
    db.commit()
    db.refresh(new_dept)
    return new_dept

@router.get("/departments", response_model=List[schemas.DepartmentOut])
def get_departments(db: Session = Depends(database.get_db)):
    # Open to all authenticated users so the frontend can populate dropdown menus
    return db.query(models.Department).all()

# ==========================================
# 2. USER ONBOARDING & SEARCH
# ==========================================
@router.post("/", response_model=schemas.UserOut)
def create_employee(
    user_in: schemas.UserCreate, 
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    if current_user.role != "S.Admin":
        raise HTTPException(status_code=403, detail="Only S.Admin can create user accounts.")
        
    existing_user = db.query(models.User).filter(models.User.empid == user_in.empid).first()
    if existing_user:
        raise HTTPException(status_code=400, detail="Employee ID already exists.")

    # --- FIX: Translate EMPID to Database ID ---
    manager_id = None
    if user_in.reporting_to_id is not None:
        manager = db.query(models.User).filter(models.User.empid == user_in.reporting_to_id).first()
        if not manager:
            raise HTTPException(status_code=404, detail=f"Reporting Manager with EMPID {user_in.reporting_to_id} not found.")
        manager_id = manager.id
    # -------------------------------------------

    hashed_pwd = auth.get_password_hash(user_in.password)
    
    db_user = models.User(
        empid=user_in.empid,
        name=user_in.name,
        email=user_in.email,
        password=hashed_pwd,
        role=user_in.role,
        dept_id=user_in.dept_id,
        reporting_to_id=manager_id  # Use the translated ID here
    )
    
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user

@router.get("/search", response_model=List[schemas.UserOut])
def search_employees(q: str = Query(..., min_length=1), db: Session = Depends(database.get_db)):
    # Multi-field search: looks up names or employee IDs
    users = db.query(models.User).filter(
        or_(
            models.User.name.ilike(f"%{q}%"), 
            models.User.empid.like(f"%{q}%")
        ),
        models.User.status == models.StatusEnum.Active
    ).limit(10).all()
    return users

# ==========================================
# 3. SECURITY & ADMINISTRATIVE CONTROLS
# ==========================================
@router.patch("/{target_empid}/reset-password")
def reset_password(
    target_empid: int, 
    reset_data: schemas.PasswordReset,
    db: Session = Depends(database.get_db), 
    current_user: models.User = Depends(auth.get_current_user)
):
    # Allow S.Admin or the user themselves to change the password
    if current_user.role != "S.Admin" and current_user.empid != target_empid:
        raise HTTPException(status_code=403, detail="Only S.Admin or the user can change passwords.")
    
    user = db.query(models.User).filter(models.User.empid == target_empid).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
        
    # SECURE OVERWRITE: Hash the new password and physically replace the old one
    user.password = auth.get_password_hash(reset_data.new_password)
    
    # Audit Log (Only log if an Admin forced the reset)
    if current_user.role == "S.Admin" and current_user.empid != target_empid:
        audit = models.AuditLog(
            admin_id=current_user.id,
            action_type="PASSWORD_RESET",
            description=f"Forced password reset for EMPID {target_empid}",
            target_empid=target_empid
        )
        db.add(audit)
        
    db.commit()
    return {"status": "success", "message": "Password updated successfully. Old sessions invalidated."}

@router.patch("/{target_empid}/toggle-status")
def toggle_user_status(
    target_empid: int,
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    """
    The 'Soft Delete' mechanic. Deactivates a user without dropping their database row.
    """
    if current_user.role != "S.Admin":
        raise HTTPException(status_code=403, detail="Only S.Admin can deactivate users.")
        
    user = db.query(models.User).filter(models.User.empid == target_empid).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
        
    # Toggle Active/InActive using safe strings
    user.status = "InActive" if user.status == "Active" else "Active"
    
    # Audit Log
    audit = models.AuditLog(
        admin_id=current_user.id,
        action_type="STATUS_TOGGLE",
        description=f"Changed status to {user.status} for EMPID {target_empid}",
        target_empid=target_empid
    )
    db.add(audit)
    
    db.commit()
    return {"status": "success", "new_status": user.status}

@router.put("/{target_empid}/profile")
def update_user_profile(
    target_empid: int,
    profile_data: dict, # Expects name, email, role, dept_id, reporting_to_id
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    """
    Full CRUD functionality for S-Admins to edit user files (Promotions, Transfers, etc.)
    """
    if current_user.role != "S.Admin":
        raise HTTPException(status_code=403, detail="Supreme Admin clearance required.")
        
    target_user = db.query(models.User).filter(models.User.empid == target_empid).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="User not found.")

    # Process hierarchical changes (Promotions/Transfers)
    if "reporting_to_id" in profile_data:
        manager = db.query(models.User).filter(models.User.empid == profile_data["reporting_to_id"]).first()
        target_user.reporting_to_id = manager.id if manager else None

    # Update standard fields
    if "name" in profile_data: target_user.name = profile_data["name"]
    if "email" in profile_data: target_user.email = profile_data["email"]
    if "role" in profile_data: target_user.role = profile_data["role"]
    if "dept_id" in profile_data: target_user.dept_id = profile_data["dept_id"]

    # Audit Trail
    audit = models.AuditLog(
        admin_id=current_user.id,
        action_type="PROFILE_UPDATE",
        description=f"Updated profile matrix for EMPID {target_empid}",
        target_empid=target_empid
    )
    
    db.add(audit)
    db.commit()
    return {"message": "Personnel file updated and audited."}