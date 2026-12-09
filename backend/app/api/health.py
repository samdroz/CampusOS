from fastapi import APIRouter, Depends, HTTPException, status
from datetime import datetime
from sqlalchemy.orm import Session
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.services.migration_service import is_database_healthy

router = APIRouter(tags=["Health"])


@router.get("/health")
def health_check(db: Session = Depends(get_db)):
    healthy, reason = is_database_healthy(db.get_bind())
    if not healthy:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database not ready: {reason}",
        )
    return {
        "status": "healthy",
        "service": "CampusOS API",
        "timestamp": datetime.utcnow().isoformat(),
        "version": settings.APP_VERSION,
    }
