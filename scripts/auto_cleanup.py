import os
import sys
from datetime import datetime, timedelta

# Add the parent directory to Python's path so we can import the app modules
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.database import SessionLocal
from app.models import Ticket

def run_janitor():
    print(f"[{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] Starting Cronus Janitor Cleanup...")
    db = SessionLocal()
    
    # Calculate the date 6 months ago (approx 180 days)
    cutoff_date = datetime.utcnow() - timedelta(days=180)
    
    # Find all unstarred tickets older than 6 months
    old_tickets = db.query(Ticket).filter(
        Ticket.is_starred == False,
        Ticket.created_at < cutoff_date
    ).all()
    
    if not old_tickets:
        print("[+] No old tickets found. System is clean.")
        db.close()
        return

    deleted_count = 0
    freed_space_bytes = 0

    for ticket in old_tickets:
        # 1. Delete the physical attachment file from the server if it exists
        if ticket.attachment_path and os.path.exists(ticket.attachment_path):
            try:
                freed_space_bytes += os.path.getsize(ticket.attachment_path)
                os.remove(ticket.attachment_path)
            except Exception as e:
                print(f"[!] Failed to delete file {ticket.attachment_path}: {e}")
        
        # 2. Delete the database row
        # (Note: Associated ticket_logs will be auto-deleted because we used ON DELETE CASCADE in MySQL)
        db.delete(ticket)
        deleted_count += 1
        
    db.commit()
    db.close()
    
    # Convert freed space to Megabytes for the log output
    freed_mb = freed_space_bytes / (1024 * 1024)
    
    print(f"[+] Cleanup Complete!")
    print(f"    - Tickets Deleted: {deleted_count}")
    print(f"    - Storage Freed: {freed_mb:.2f} MB")

if __name__ == "__main__":
    run_janitor()