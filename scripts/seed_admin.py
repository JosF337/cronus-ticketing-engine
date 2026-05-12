import os
import sys

# Connect to the app environment
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.database import SessionLocal
from app.models import User
from app.auth import get_password_hash

def seed_custom_admin():
    print("=========================================")
    print("CRONUS SYSTEM: Custom Admin Provisioner")
    print("=========================================")
    db = SessionLocal()
    
    try:
        # 1. Clean up the temporary 9999 account (Security Hygiene)
        old_admin = db.query(User).filter(User.empid == 9999).first()
        if old_admin:
            print("[*] Removing legacy 9999 Admin account...")
            db.delete(old_admin)
            db.commit()
            
        # 2. Setup the target S.Admin account
        user = db.query(User).filter(User.empid == 2362337).first()
        
        if user:
            print("[*] User 2362337 found. Force-resetting credentials and tiers...")
            user.password = get_password_hash("91823937")
            user.role = "S.Admin"
            user.tier = 5
            user.status = "Active"
            db.commit()
            print("[+] Phase 2 Privileges updated successfully!")
        else:
            print("[*] User 2362337 not found. Creating Phase 2 master account...")
            new_admin = User(
                empid=2362337,
                name="System Architect",
                role="S.Admin",
                tier=5,
                password=get_password_hash("91823937"),
                status="Active"
            )
            db.add(new_admin)
            db.commit()
            print("[+] Executive Admin (2362337) created successfully!")
            
    except Exception as e:
        print(f"\n[!] CRITICAL DATABASE ERROR:\n{e}")
    finally:
        db.close()

if __name__ == "__main__":
    seed_custom_admin()