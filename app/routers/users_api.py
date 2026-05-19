from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
from typing import List
from .. import models, schemas, database, auth

router = APIRouter()

# ==========================================
# PHASE 2: EXECUTIVE PERSONNEL ENDPOINTS
# ==========================================

@router.get("/me", response_model=schemas.UserOut)
def get_me(current_user: models.User = Depends(auth.get_current_user)):
    return current_user

@router.post("/departments", response_model=schemas.DepartmentOut)
def create_department(dept: schemas.DepartmentCreate, db: Session = Depends(database.get_db), current_user: models.User = Depends(auth.get_current_user)):
    if current_user.role not in ["Admin", "S.Admin"]:
        raise HTTPException(status_code=403, detail="Unauthorized.")
        
    existing = db.query(models.Department).filter(models.Department.dept_code == dept.dept_code).first()
    if existing:
        raise HTTPException(status_code=400, detail="Department Code already exists.")
        
    new_dept = models.Department(**dept.model_dump())
    db.add(new_dept)
    db.commit()
    db.refresh(new_dept)
    return new_dept

@router.get("/departments", response_model=List[schemas.DepartmentOut])
def get_departments(db: Session = Depends(database.get_db)):
    return db.query(models.Department).all()

@router.get("/all", response_model=List[schemas.UserOut])
def get_all_users(db: Session = Depends(database.get_db), current_user: models.User = Depends(auth.get_current_user)):
    if current_user.role not in ["Admin", "S.Admin"]:
        raise HTTPException(status_code=403, detail="Unauthorized.")
    return db.query(models.User).all()

@router.put("/{target_empid}/profile")
def update_user_profile(target_empid: int, payload: dict = Body(...), db: Session = Depends(database.get_db), current_user: models.User = Depends(auth.get_current_user)):
    if current_user.role not in ["Admin", "S.Admin"]:
        raise HTTPException(status_code=403, detail="Unauthorized to edit personnel files.")
        
    target_user = db.query(models.User).filter(models.User.empid == target_empid).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="Target Employee ID not found.")
        
    # Dynamically update provided fields
    if "name" in payload: target_user.name = payload["name"]
    if "email" in payload: target_user.email = payload["email"]
    if "role" in payload: target_user.role = payload["role"]
    if "tier" in payload: target_user.tier = payload["tier"]
    if "dept_id" in payload: target_user.dept_id = payload["dept_id"]
    if "status" in payload: target_user.status = payload["status"] # V2.2: Soft Delete
    
    if "password" in payload and payload["password"]:
        target_user.password = auth.get_password_hash(payload["password"])
    
    # --- TRANSLATION LAYER: EmpID -> DB ID ---
    if "reporting_to_id" in payload:
        if payload["reporting_to_id"] is not None and payload["reporting_to_id"] != "":
            manager = db.query(models.User).filter(models.User.empid == int(payload["reporting_to_id"])).first()
            if not manager:
                raise HTTPException(status_code=400, detail=f"Manager with EmpID #{payload['reporting_to_id']} not found.")
            target_user.reporting_to_id = manager.id
        else:
            target_user.reporting_to_id = None
    
    db.commit()
    return {"status": "Profile successfully updated"}

@router.post("/", response_model=schemas.UserOut)
def create_user(user: schemas.UserCreate, db: Session = Depends(database.get_db), current_user: models.User = Depends(auth.get_current_user)):
    if current_user.role not in ["Admin", "S.Admin"]:
        raise HTTPException(status_code=403, detail="Not authorized to create users")
        
    existing = db.query(models.User).filter(models.User.empid == user.empid).first()
    if existing:
        raise HTTPException(status_code=400, detail="Employee ID already exists")

    user_data = user.model_dump(exclude={"password"})
    
    # --- TRANSLATION LAYER: EmpID -> DB ID ---
    if user_data.get("reporting_to_id"):
        manager = db.query(models.User).filter(models.User.empid == user_data["reporting_to_id"]).first()
        if not manager:
            raise HTTPException(status_code=400, detail=f"Manager with EmpID #{user_data['reporting_to_id']} not found.")
        user_data["reporting_to_id"] = manager.id

    hashed_password = auth.get_password_hash(user.password)
    new_user = models.User(**user_data, password=hashed_password)
    
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return new_user