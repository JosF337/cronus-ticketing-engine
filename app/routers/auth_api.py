from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from .. import models, schemas, database, auth

router = APIRouter()

@router.post("/login", response_model=schemas.Token)
def login_for_access_token(
    db: Session = Depends(database.get_db),
    form_data: OAuth2PasswordRequestForm = Depends()
):
    # --- BOOTSTRAP S.ADMIN BYPASS ---
    if form_data.username == "9999" and form_data.password == "admin":
        user = db.query(models.User).filter(models.User.empid == 9999).first()
        if not user:
            hashed_pwd = auth.get_password_hash("admin")
            user = models.User(
                empid=9999, 
                name="System Admin", 
                role="S.Admin",  # FIX: Passing exact string to satisfy MySQL
                password=hashed_pwd, 
                status="Active"  # FIX: Passing exact string
            )
            db.add(user)
            db.commit()
            db.refresh(user)
        
        access_token = auth.create_access_token(
            data={"sub": str(user.empid), "role": str(user.role)}
        )
        return {"access_token": access_token, "token_type": "bearer"}
    # --------------------------------

    try:
        empid_val = int(form_data.username)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Employee ID must be a number."
        )

    user = db.query(models.User).filter(models.User.empid == empid_val).first()
    
    if not user or not auth.verify_password(form_data.password, user.password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect Employee ID or Password.",
            headers={"WWW-Authenticate": "Bearer"},
        )
        
    if user.status != "Active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated. Contact the IT Department."
        )
    
    access_token = auth.create_access_token(data={"sub": str(user.empid), "role": str(user.role)})
    return {"access_token": access_token, "token_type": "bearer"}