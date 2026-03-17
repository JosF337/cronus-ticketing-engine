import os
import sys

# Connect to the app environment
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.database import SessionLocal
from app.models import User, RoleEnum, StatusEnum
from app.auth import get_password_hash

def seed_master_account():
    print("Initiating Database Connection...")
    db = SessionLocal()
    
    try:
        # Check if 9999 exists
        user = db.query(User).filter(User.empid == 9999).first()
        
        if user:
            print("[*] User 9999 already exists. Force-resetting password to 'admin'...")
            user.password = get_password_hash("admin")
            db.commit()
            print("[+] Password updated successfully! Try logging in now.")
        else:
            print("[*] User 9999 not found. Creating master account...")
            new_admin = User(
                empid=9999,
                name="System Admin",
                role=RoleEnum.S_Admin,
                password=get_password_hash("admin"),
                status=StatusEnum.Active
            )
            db.add(new_admin)
            db.commit()
            print("[+] Admin created successfully! Try logging in now.")
            
    except Exception as e:
        print(f"\n[!] CRITICAL DATABASE ERROR:\n{e}\n")
        print("This usually means your .env file is pointing to the old database instead of 'cronus_ticketing_v2'.")
    finally:
        db.close()

if __name__ == "__main__":
    seed_master_account()