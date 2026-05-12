import os
import sys

# Connect to the app environment
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.database import engine
from app import models

def reset_and_build_database():
    print("=========================================")
    print("CRONUS SYSTEM: Database Architect Booting")
    print("=========================================")
    
    try:
        # 1. Safely tear down the old architecture
        print("[*] 1/2: Dropping legacy tables (Cleaning slate)...")
        models.Base.metadata.drop_all(bind=engine)
        
        # 2. Build the new Phase 2 architecture based strictly on models.py
        print("[*] 2/2: Compiling and deploying Phase 2 Schema...")
        models.Base.metadata.create_all(bind=engine)
        
        print("[+] Architecture successfully deployed to MySQL!")
        
    except Exception as e:
        print(f"\n[!] CRITICAL DEPLOYMENT ERROR:\n{e}")

if __name__ == "__main__":
    reset_and_build_database()