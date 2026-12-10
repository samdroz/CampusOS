from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import Dict, Any
from backend.app.core.database import get_db
from backend.app.core.security import verify_csrf_protection
from backend.app.models.models import Setting

router = APIRouter(prefix="/settings", tags=["Settings"])

DEFAULT_SETTINGS = {
    "student_name": "",
    "student_id": "",
    "major": "",
    "attendance_threshold": "75.0",
    "attendance_excused_policy": "exclude",
    "attendance_cancelled_policy": "exclude",
    "week_start": "monday",
    "theme": "light",
    "density": "comfortable",
    "risk_alerts_attendance": "true",
    "risk_alerts_marks": "true",
    "risk_alerts_deadlines": "true",
    "enable_notifications": "true",
    "playful_messages": "true",
    "post_migration_notice_dismissed": "false",
    "auto_backup_enabled": "false",
    "auto_backup_interval_hours": "24",
    "backup_retention_count": "10",
    "custom_backup_dir": "",
}

@router.get("", response_model=Dict[str, Any])
def get_settings(db: Session = Depends(get_db)):
    db_settings = db.query(Setting).all()
    res = dict(DEFAULT_SETTINGS)
    for s in db_settings:
        res[s.key] = s.value
    return res

@router.post("", response_model=Dict[str, Any], dependencies=[Depends(verify_csrf_protection)])
def update_settings(updates: Dict[str, Any], db: Session = Depends(get_db)):
    # Validate attendance threshold if present
    if "attendance_threshold" in updates:
        try:
            val = float(updates["attendance_threshold"])
            if val <= 0 or val > 100:
                raise ValueError()
        except (ValueError, TypeError):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Attendance warning threshold must be a number between 1 and 100.",
            )

    if "attendance_excused_policy" in updates:
        if str(updates["attendance_excused_policy"]) not in ("exclude", "count_as_attended"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="attendance_excused_policy must be 'exclude' or 'count_as_attended'.",
            )

    if "attendance_cancelled_policy" in updates:
        if str(updates["attendance_cancelled_policy"]) != "exclude":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="attendance_cancelled_policy currently supports 'exclude'.",
            )

    if "auto_backup_interval_hours" in updates:
        try:
            hrs = int(updates["auto_backup_interval_hours"])
            if hrs < 1 or hrs > 720:
                raise ValueError()
        except (ValueError, TypeError):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="auto_backup_interval_hours must be between 1 and 720.",
            )

    if "backup_retention_count" in updates:
        try:
            ret = int(updates["backup_retention_count"])
            if ret < 1 or ret > 100:
                raise ValueError()
        except (ValueError, TypeError):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="backup_retention_count must be between 1 and 100.",
            )

    for k, v in updates.items():
        st = db.query(Setting).filter(Setting.key == k).first()
        val_str = str(v)
        if st:
            st.value = val_str
        else:
            db.add(Setting(key=k, value=val_str))

    db.commit()

    db_settings = db.query(Setting).all()
    res = dict(DEFAULT_SETTINGS)
    for s in db_settings:
        res[s.key] = s.value
    return res
