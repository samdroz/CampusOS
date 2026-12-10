from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from datetime import datetime
from backend.app.core.database import get_db
from backend.app.core.security import verify_csrf_protection
from backend.app.models.models import Note, Semester, Subject
from backend.app.schemas.schemas import NoteCreate, NoteUpdate, NoteOut
from backend.app.services.semester_service import ensure_semester_writable, resolve_semester

router = APIRouter(prefix="/notes", tags=["Notes"])


def note_to_out(n: Note) -> NoteOut:
    return NoteOut(
        id=n.id,
        semester_id=n.semester_id,
        subject_id=n.subject_id,
        title=n.title,
        content=n.content,
        tags=n.tags,
        color=getattr(n, "color", None),
        is_pinned=n.is_pinned,
        created_at=n.created_at,
        updated_at=n.updated_at,
        subject_name=n.subject.name if n.subject else None,
        subject_code=n.subject.code if n.subject else None,
        subject_color=n.subject.color if n.subject else None,
    )


@router.get("", response_model=List[NoteOut])
def get_notes(
    semester_id: Optional[int] = Query(None),
    subject_id: Optional[int] = None,
    tag: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
):
    sem = resolve_semester(db, semester_id, create_if_missing=False)
    if not sem:
        return []

    query = db.query(Note).outerjoin(Subject).filter(Note.semester_id == sem.id)

    if subject_id:
        query = query.filter(Note.subject_id == subject_id)
    if tag:
        tag_pat = f"%{tag.strip()}%"
        query = query.filter(Note.tags.ilike(tag_pat))
    if search:
        search_pat = f"%{search.strip()}%"
        query = query.filter(
            (Note.title.ilike(search_pat)) | (Note.content.ilike(search_pat))
        )

    notes = query.order_by(Note.is_pinned.desc(), Note.updated_at.desc()).all()
    return [note_to_out(n) for n in notes]


@router.post("", response_model=NoteOut, status_code=status.HTTP_201_CREATED, dependencies=[Depends(verify_csrf_protection)])
def create_note(data: NoteCreate, db: Session = Depends(get_db)):
    subject: Optional[Subject] = None
    if data.subject_id:
        subject = db.query(Subject).filter(Subject.id == data.subject_id).first()
        if not subject:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    if data.semester_id is not None:
        sem = resolve_semester(db, data.semester_id, create_if_missing=False)
        if subject and subject.semester_id != sem.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Note subject does not belong to the specified semester.",
            )
    elif subject is not None:
        sem = resolve_semester(db, subject.semester_id, create_if_missing=False)
    else:
        sem = resolve_semester(db, None, create_if_missing=True)

    ensure_semester_writable(sem)

    note = Note(
        semester_id=sem.id,
        subject_id=data.subject_id,
        title=data.title.strip(),
        content=data.content,
        tags=data.tags,
        color=data.color,
        is_pinned=data.is_pinned,
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return note_to_out(note)


@router.get("/{note_id}", response_model=NoteOut)
def get_note(
    note_id: int,
    semester_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note or (semester_id is not None and note.semester_id != semester_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Note not found")
    return note_to_out(note)


@router.put("/{note_id}", response_model=NoteOut, dependencies=[Depends(verify_csrf_protection)])
def update_note(note_id: int, data: NoteUpdate, db: Session = Depends(get_db)):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Note not found")

    sem = db.query(Semester).filter(Semester.id == note.semester_id).first()
    if sem:
        ensure_semester_writable(sem)

    if data.subject_id is not None:
        if data.subject_id != 0:
            subject = db.query(Subject).filter(Subject.id == data.subject_id).first()
            if not subject:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
            if subject.semester_id != note.semester_id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Note subject must belong to the same semester as the note.",
                )
            note.subject_id = data.subject_id
        else:
            note.subject_id = None

    if data.title is not None:
        clean_title = data.title.strip()
        if not clean_title:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Title cannot be empty")
        note.title = clean_title

    if data.content is not None:
        note.content = data.content
    if data.tags is not None:
        note.tags = data.tags
    if "color" in data.model_fields_set:
        note.color = data.color
    if data.is_pinned is not None:
        note.is_pinned = data.is_pinned

    note.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(note)
    return note_to_out(note)


@router.delete("/{note_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(verify_csrf_protection)])
def delete_note(note_id: int, db: Session = Depends(get_db)):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Note not found")
    sem = db.query(Semester).filter(Semester.id == note.semester_id).first()
    if sem:
        ensure_semester_writable(sem)
    db.delete(note)
    db.commit()
    return None
