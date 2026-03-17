import os
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from dotenv import load_dotenv

# Load variables from the .env file
load_dotenv()

SQLALCHEMY_DATABASE_URL = os.getenv("DATABASE_URL")

# Create the SQLAlchemy engine
# pool_recycle ensures idle connections to MySQL don't drop unexpectedly
engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    pool_recycle=3600
)

# Each instance of SessionLocal is a separate database session
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Base class for the SQLAlchemy models
Base = declarative_base()

# Dependency generator to provide a DB session to API routes
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()