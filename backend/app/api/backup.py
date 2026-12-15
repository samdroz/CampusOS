from fastapi import APIRouter, Depends, HTTPException, status, Body, Request
from pathlib import Path
from sqlalchemy.orm import Session
from typing import Dict, Any, List
from backend.app.core.database import get_db
from backend.app.core.security import verify_csrf_protection
from backend.app.models.models import BackupHistory, Setting
from backend.app.schemas.analytics import (
    BackupConfigOut,
    BackupConfigUpdate,
    BackupCreateRequest,
    BackupHistoryOut,
    SemesterImportCommitRequest,
    SemesterImportPreviewOut,
    SemesterImportPreviewRequest,
)
from backend.app.services.backup_service import (
    commit_semester_import,
    create_pre_restore_snapshot,
    create_verified_backup,
    export_all_data,
    export_semester_package,
    get_backup_config,
    import_all_data,
    list_backup_history,
    preview_semester_import,
    prune_backup_history,
    restore_from_backup_history,
    seed_demo_data,
)

router = APIRouter(tags=["Data Management"])


@router.get("/export")
def export_data(db: Session = Depends(get_db)):
    return export_all_data(db)


MAX_FULL_IMPORT_BYTES = 50 * 1024 * 1024  # 50 MiB


@router.post("/import")
async def import_data(
    request: Request,
    db: Session = Depends(get_db),
):
    verify_csrf_protection(request)
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > MAX_FULL_IMPORT_BYTES:
                raise HTTPException(
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                    detail=f"Import payload exceeds maximum allowed size ({MAX_FULL_IMPORT_BYTES} bytes).",
                )
        except ValueError:
            pass
    raw_body = await request.body()
    if len(raw_body) > MAX_FULL_IMPORT_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_ENTITY_TOO_LARGE,
            detail=f"Import payload exceeds maximum allowed size ({MAX_FULL_IMPORT_BYTES} bytes).",
        )
    try:
        import json
        payload = json.loads(raw_body.decode("utf-8"))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid JSON payload: {exc}",
        ) from exc
    if not isinstance(payload, dict):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Import payload must be a JSON object.",
        )
    try:
        create_pre_restore_snapshot(db, reason="Pre-restore snapshot before JSON full import")
    except Exception as pre_exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Aborted restore: mandatory pre-restore backup failed ({pre_exc}).",
        ) from pre_exc
    try:
        counts = import_all_data(db, payload, wipe_existing=True)
        return {
            "status": "success",
            "message": "Data imported successfully.",
            "imported_counts": counts,
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Import failed: {str(e)}",
        )


@router.get("/backup/history", response_model=List[BackupHistoryOut])
def get_backups_history(db: Session = Depends(get_db)):
    return list_backup_history(db)


@router.get("/backup/config", response_model=BackupConfigOut)
def get_backup_configuration(db: Session = Depends(get_db)):
    return get_backup_config(db)


@router.put("/backup/config", response_model=BackupConfigOut, dependencies=[Depends(verify_csrf_protection)])
def update_backup_configuration(
    data: BackupConfigUpdate,
    db: Session = Depends(get_db),
):
    if data.custom_backup_dir is not None:
        raw_dir = data.custom_backup_dir.strip()
        if raw_dir:
            cand = Path(raw_dir).expanduser().resolve()
            if cand.exists() and not cand.is_dir():
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Custom backup path must be a folder, not an existing file.",
                )
            try:
                cand.mkdir(parents=True, exist_ok=True)
            except OSError as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Cannot create or access backup folder: {exc}",
                ) from exc
        st = db.query(Setting).filter(Setting.key == "custom_backup_dir").first()
        if st:
            st.value = raw_dir
        else:
            db.add(Setting(key="custom_backup_dir", value=raw_dir))

    if data.auto_backup_enabled is not None:
        val = "true" if data.auto_backup_enabled else "false"
        st = db.query(Setting).filter(Setting.key == "auto_backup_enabled").first()
        if st:
            st.value = val
        else:
            db.add(Setting(key="auto_backup_enabled", value=val))

    if data.auto_backup_interval_hours is not None:
        st = db.query(Setting).filter(Setting.key == "auto_backup_interval_hours").first()
        if st:
            st.value = str(data.auto_backup_interval_hours)
        else:
            db.add(Setting(key="auto_backup_interval_hours", value=str(data.auto_backup_interval_hours)))

    if data.backup_retention_count is not None:
        st = db.query(Setting).filter(Setting.key == "backup_retention_count").first()
        if st:
            st.value = str(data.backup_retention_count)
        else:
            db.add(Setting(key="backup_retention_count", value=str(data.backup_retention_count)))

    db.commit()
    if data.backup_retention_count is not None:
        prune_backup_history(db, retention_count=data.backup_retention_count)
    return get_backup_config(db)


@router.post("/backup/create", response_model=BackupHistoryOut, status_code=status.HTTP_201_CREATED, dependencies=[Depends(verify_csrf_protection)])
def create_manual_backup_snapshot(
    data: BackupCreateRequest = Body(default=BackupCreateRequest()),
    db: Session = Depends(get_db),
):
    try:
        return create_verified_backup(
            db,
            backup_type="manual",
            format_type=data.format_type,
            notes=data.notes,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Backup creation failed: {exc}",
        ) from exc


@router.post("/backup/restore-snapshot/{history_id}", dependencies=[Depends(verify_csrf_protection)])
def restore_snapshot(history_id: int, db: Session = Depends(get_db)):
    try:
        res = restore_from_backup_history(db, history_id)
        return {"status": "success", "detail": res}
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Snapshot restore failed: {exc}",
        ) from exc


@router.delete("/backup/history/{history_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(verify_csrf_protection)])
def delete_backup_entry(history_id: int, db: Session = Depends(get_db)):
    row = db.query(BackupHistory).filter(BackupHistory.id == history_id).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup entry not found")
    try:
        Path(row.file_path).unlink(missing_ok=True)
    except OSError:
        pass
    db.delete(row)
    db.commit()
    return None


@router.get("/backup/semesters/{semester_id}/export")
def export_single_semester(semester_id: int, db: Session = Depends(get_db)):
    try:
        return export_semester_package(db, semester_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/backup/semesters/import/preview", response_model=SemesterImportPreviewOut, dependencies=[Depends(verify_csrf_protection)])
def preview_import_single_semester(data: SemesterImportPreviewRequest, db: Session = Depends(get_db)):
    return preview_semester_import(db, data.payload)


@router.post("/backup/semesters/import", status_code=status.HTTP_201_CREATED, dependencies=[Depends(verify_csrf_protection)])
def commit_import_single_semester(data: SemesterImportCommitRequest, db: Session = Depends(get_db)):
    try:
        return commit_semester_import(
            db,
            raw_payload=data.payload,
            confirm=data.confirm,
            custom_semester_name=data.custom_semester_name,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/seed")
def seed_data(
    request: Request,
    payload: Dict[str, Any] = Body(default={}),
    db: Session = Depends(get_db),
):
    verify_csrf_protection(request)
    if not payload.get("confirm", False):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Seeding demo data requires deliberate confirmation. Provide {'confirm': true}.",
        )

    semester_id = payload.get("semester_id")
    try:
        counts = seed_demo_data(db, semester_id=semester_id)
        return {
            "status": "success",
            "message": "Demo data seeded successfully.",
            "counts": counts,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Seeding failed: {str(e)}",
        )
