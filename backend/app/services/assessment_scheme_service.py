from typing import Dict, List, Optional, Tuple
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from backend.app.models.models import (
    AssessmentComponent,
    AssessmentScheme,
    InternalAssessment,
    Semester,
    Subject,
)
from backend.app.schemas.performance import (
    AssessmentComponentItem,
    AssessmentCopySemesterRequest,
    AssessmentImpactCheckOut,
    AssessmentImpactItem,
    AssessmentSchemeBundleOut,
    AssessmentSchemeOut,
    AssessmentSchemeUpsert,
    AssessmentTemplateSaveRequest,
    ResolvedSubjectSchemeOut,
)
from backend.app.services.semester_service import ensure_semester_writable, resolve_semester


LEGACY_CATEGORY_MAP = [
    ("Internal 1", "exam", ["internal_exam", "model_exam"], 50.0),
    ("Internal 2", "exam", ["continuous_assessment", "quiz"], 50.0),
    ("Assignment", "assignment", ["assignment"], 20.0),
    ("Lab", "lab", ["lab", "practical"], 50.0),
]


def _default_starter_scheme(semester_id: Optional[int]) -> AssessmentSchemeOut:
    return AssessmentSchemeOut(
        id=None,
        semester_id=semester_id,
        calculation_method="sum_applicable",
        final_max_marks=100.0,
        rounding_mode="half_up",
        manual_final_only=False,
        components=[
            AssessmentComponentItem(
                name="Internal 1",
                component_type="exam",
                max_marks=50.0,
                weight=50.0,
                is_required=True,
                is_included=True,
                is_enabled=True,
                sort_order=0,
            ),
            AssessmentComponentItem(
                name="Internal 2",
                component_type="exam",
                max_marks=50.0,
                weight=50.0,
                is_required=True,
                is_included=True,
                is_enabled=True,
                sort_order=1,
            ),
        ],
    )


def _scheme_to_out(scheme: AssessmentScheme) -> AssessmentSchemeOut:
    return AssessmentSchemeOut(
        id=scheme.id,
        semester_id=scheme.semester_id,
        subject_category=scheme.subject_category,
        subject_id=scheme.subject_id,
        template_name=scheme.template_name,
        calculation_method=scheme.calculation_method,
        best_n_count=scheme.best_n_count,
        final_max_marks=scheme.final_max_marks,
        rounding_mode=scheme.rounding_mode,
        min_passing_marks=scheme.min_passing_marks,
        manual_final_only=scheme.manual_final_only,
        components=[
            AssessmentComponentItem.model_validate(c)
            for c in sorted(scheme.components, key=lambda x: (x.sort_order, x.id))
        ],
    )


def ensure_legacy_scheme_if_needed(db: Session, semester_id: int) -> None:
    """
    If a semester has existing InternalAssessment rows but no AssessmentScheme yet,
    lazily materialize a semester default scheme preserving existing components and linking component_id.
    """
    existing = (
        db.query(AssessmentScheme)
        .filter(AssessmentScheme.semester_id == semester_id)
        .first()
    )
    if existing:
        return

    ias = (
        db.query(InternalAssessment)
        .filter(InternalAssessment.semester_id == semester_id)
        .all()
    )
    if not ias:
        return

    scheme = AssessmentScheme(
        semester_id=semester_id,
        calculation_method="sum_applicable",
        final_max_marks=100.0,
        rounding_mode="half_up",
        manual_final_only=False,
    )
    db.add(scheme)
    db.flush()

    created_comps: Dict[str, AssessmentComponent] = {}
    used_cats = {ia.category for ia in ias}
    order = 0
    for name, ctype, cats, default_max in LEGACY_CATEGORY_MAP:
        matching_ias = [ia for ia in ias if ia.category in cats]
        if not matching_ias and len(used_cats) > 0:
            # Keep classic 4 columns if user already had assessments in this semester
            pass
        max_m = matching_ias[0].max_marks if matching_ias else default_max
        comp = AssessmentComponent(
            scheme_id=scheme.id,
            name=name,
            component_type=ctype,
            max_marks=max_m,
            weight=max_m,
            is_required=True,
            is_included=True,
            is_enabled=True,
            is_archived=False,
            sort_order=order,
        )
        db.add(comp)
        db.flush()
        order += 1
        for c in cats:
            created_comps[c] = comp

    for ia in ias:
        if ia.component_id is None and ia.category in created_comps:
            ia.component_id = created_comps[ia.category].id

    db.commit()


def resolve_scheme_for_subject(
    schemes: List[AssessmentScheme],
    subject: Subject,
) -> Tuple[str, Optional[AssessmentScheme]]:
    """
    Hierarchy:
      1. Individual subject override (subject_id == subject.id)
      2. Subject category template (subject_category == subject.category and subject_id is None)
      3. Semester default (subject_category is None and subject_id is None)
    """
    by_subj = next((s for s in schemes if s.subject_id == subject.id), None)
    if by_subj:
        return "subject", by_subj

    cat = (subject.category or "theory").lower()
    by_cat = next(
        (s for s in schemes if s.subject_id is None and (s.subject_category or "").lower() == cat),
        None,
    )
    if by_cat:
        return "category", by_cat

    by_sem = next(
        (s for s in schemes if s.subject_id is None and not s.subject_category),
        None,
    )
    if by_sem:
        return "semester", by_sem

    return "default", None


def get_assessment_scheme_bundle(
    db: Session, semester_id: Optional[int] = None
) -> AssessmentSchemeBundleOut:
    sem = resolve_semester(db, semester_id, create_if_missing=False)
    if not sem:
        return AssessmentSchemeBundleOut(semester_id=None)

    ensure_legacy_scheme_if_needed(db, sem.id)

    schemes = (
        db.query(AssessmentScheme)
        .filter(AssessmentScheme.semester_id == sem.id)
        .order_by(AssessmentScheme.id.asc())
        .all()
    )
    templates = (
        db.query(AssessmentScheme)
        .filter(AssessmentScheme.semester_id.is_(None), AssessmentScheme.template_name.isnot(None))
        .order_by(AssessmentScheme.template_name.asc())
        .all()
    )
    subjects = db.query(Subject).filter(Subject.semester_id == sem.id).all()

    resolved_by_subject: Dict[int, ResolvedSubjectSchemeOut] = {}
    for subj in subjects:
        src, scheme_obj = resolve_scheme_for_subject(schemes, subj)
        out = _scheme_to_out(scheme_obj) if scheme_obj else _default_starter_scheme(sem.id)
        resolved_by_subject[subj.id] = ResolvedSubjectSchemeOut(source=src, scheme=out)

    return AssessmentSchemeBundleOut(
        semester_id=sem.id,
        schemes=[_scheme_to_out(s) for s in schemes],
        templates=[_scheme_to_out(t) for t in templates],
        resolved_by_subject=resolved_by_subject,
    )


def _find_scheme_by_scope(
    db: Session,
    semester_id: int,
    subject_category: Optional[str],
    subject_id: Optional[int],
) -> Optional[AssessmentScheme]:
    q = db.query(AssessmentScheme).filter(AssessmentScheme.semester_id == semester_id)
    if subject_id is not None:
        q = q.filter(AssessmentScheme.subject_id == subject_id)
    elif subject_category:
        q = q.filter(
            AssessmentScheme.subject_id.is_(None),
            AssessmentScheme.subject_category == subject_category,
        )
    else:
        q = q.filter(
            AssessmentScheme.subject_id.is_(None),
            AssessmentScheme.subject_category.is_(None),
        )
    return q.first()


def check_assessment_scheme_impact(
    db: Session, data: AssessmentSchemeUpsert
) -> AssessmentImpactCheckOut:
    sem = resolve_semester(db, data.semester_id, create_if_missing=False)
    if not sem:
        return AssessmentImpactCheckOut(impacts=[])

    existing = _find_scheme_by_scope(db, sem.id, data.subject_category, data.subject_id)
    if not existing:
        return AssessmentImpactCheckOut(impacts=[])

    incoming_by_id = {c.id: c for c in data.components if c.id is not None}
    impacts: List[AssessmentImpactItem] = []

    for comp in existing.components:
        if comp.is_archived:
            continue
        linked = (
            db.query(InternalAssessment)
            .filter(InternalAssessment.component_id == comp.id)
            .all()
        )
        if not linked:
            continue

        subj_names = sorted(
            {
                ia.subject.code or ia.subject.name
                for ia in linked
                if ia.subject is not None
            }
        )
        if comp.id not in incoming_by_id:
            impacts.append(
                AssessmentImpactItem(
                    component_id=comp.id,
                    component_name=comp.name,
                    reason="Component removed while recorded marks exist",
                    affected_records_count=len(linked),
                    affected_subject_names=subj_names,
                )
            )
        else:
            new_comp = incoming_by_id[comp.id]
            exceeding = [
                ia
                for ia in linked
                if ia.obtained_marks is not None and ia.obtained_marks > new_comp.max_marks
            ]
            if exceeding:
                impacts.append(
                    AssessmentImpactItem(
                        component_id=comp.id,
                        component_name=comp.name,
                        reason=f"Existing recorded marks exceed new max ({new_comp.max_marks})",
                        affected_records_count=len(exceeding),
                        affected_subject_names=sorted(
                            {ia.subject.code or ia.subject.name for ia in exceeding if ia.subject}
                        ),
                    )
                )

    return AssessmentImpactCheckOut(impacts=impacts)


def upsert_assessment_scheme(
    db: Session, data: AssessmentSchemeUpsert
) -> AssessmentSchemeOut:
    sem = resolve_semester(db, data.semester_id, create_if_missing=False)
    if not sem:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Semester not found")
    ensure_semester_writable(sem)

    if data.calculation_method == "weighted_average" and not data.manual_final_only:
        included = [c for c in data.components if c.is_enabled and c.is_included and not c.is_archived]
        if included:
            total_w = sum((c.weight if c.weight is not None else 0.0) for c in included)
            if abs(total_w - 100.0) > 0.01 and abs(total_w - data.final_max_marks) > 0.01:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Weighted components must sum to 100% or {data.final_max_marks} (current sum: {round(total_w, 2)}).",
                )

    scheme = _find_scheme_by_scope(db, sem.id, data.subject_category, data.subject_id)
    if not scheme:
        scheme = AssessmentScheme(
            semester_id=sem.id,
            subject_category=data.subject_category if data.subject_id is None else None,
            subject_id=data.subject_id,
        )
        db.add(scheme)
        db.flush()

    scheme.calculation_method = "manual" if data.manual_final_only else data.calculation_method
    scheme.best_n_count = data.best_n_count
    scheme.final_max_marks = data.final_max_marks
    scheme.rounding_mode = data.rounding_mode
    scheme.min_passing_marks = data.min_passing_marks
    scheme.manual_final_only = data.manual_final_only

    existing_by_id = {c.id: c for c in scheme.components}
    kept_ids = set()

    for idx, item in enumerate(data.components):
        if item.id is not None and item.id in existing_by_id and item.id not in kept_ids:
            comp = existing_by_id[item.id]
            # Validate max_marks against recorded scores
            if item.max_marks < comp.max_marks:
                exceeding = (
                    db.query(InternalAssessment)
                    .filter(
                        InternalAssessment.component_id == comp.id,
                        InternalAssessment.obtained_marks > item.max_marks,
                    )
                    .first()
                )
                if exceeding:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=f"Cannot lower '{comp.name}' max marks to {item.max_marks} because a recorded score ({exceeding.obtained_marks}) exceeds it.",
                    )
            comp.name = item.name.strip()
            comp.component_type = item.component_type
            comp.max_marks = item.max_marks
            comp.weight = item.weight
            comp.is_required = item.is_required
            comp.is_included = item.is_included
            comp.is_enabled = item.is_enabled
            comp.is_archived = item.is_archived
            comp.sort_order = idx
            kept_ids.add(comp.id)
        else:
            comp = AssessmentComponent(
                scheme_id=scheme.id,
                name=item.name.strip(),
                component_type=item.component_type,
                max_marks=item.max_marks,
                weight=item.weight,
                is_required=item.is_required,
                is_included=item.is_included,
                is_enabled=item.is_enabled,
                is_archived=item.is_archived,
                sort_order=idx,
            )
            db.add(comp)
            db.flush()
            kept_ids.add(comp.id)

    for comp in list(scheme.components):
        if comp.id not in kept_ids:
            has_marks = (
                db.query(InternalAssessment)
                .filter(InternalAssessment.component_id == comp.id)
                .count()
            )
            if has_marks > 0:
                if data.archive_removed_with_marks:
                    comp.is_archived = True
                    comp.is_enabled = False
                elif data.delete_removed_marks:
                    db.query(InternalAssessment).filter(
                        InternalAssessment.component_id == comp.id
                    ).delete()
                    db.delete(comp)
                else:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=f"Component '{comp.name}' has {has_marks} recorded mark(s). Archive it or confirm permanent deletion.",
                    )
            else:
                db.delete(comp)

    db.commit()
    db.refresh(scheme)
    return _scheme_to_out(scheme)


def delete_assessment_scheme(db: Session, scheme_id: int) -> None:
    scheme = db.query(AssessmentScheme).filter(AssessmentScheme.id == scheme_id).first()
    if not scheme:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment scheme not found")
    if scheme.semester_id is not None:
        sem = db.query(Semester).filter(Semester.id == scheme.semester_id).first()
        if sem:
            ensure_semester_writable(sem)
    db.delete(scheme)
    db.commit()


def save_custom_assessment_template(
    db: Session, data: AssessmentTemplateSaveRequest
) -> AssessmentSchemeOut:
    scheme = AssessmentScheme(
        semester_id=None,
        template_name=data.template_name.strip(),
        calculation_method="manual" if data.manual_final_only else data.calculation_method,
        best_n_count=data.best_n_count,
        final_max_marks=data.final_max_marks,
        rounding_mode=data.rounding_mode,
        min_passing_marks=data.min_passing_marks,
        manual_final_only=data.manual_final_only,
    )
    db.add(scheme)
    db.flush()
    for idx, item in enumerate(data.components):
        db.add(
            AssessmentComponent(
                scheme_id=scheme.id,
                name=item.name.strip(),
                component_type=item.component_type,
                max_marks=item.max_marks,
                weight=item.weight,
                is_required=item.is_required,
                is_included=item.is_included,
                is_enabled=item.is_enabled,
                is_archived=False,
                sort_order=idx,
            )
        )
    db.commit()
    db.refresh(scheme)
    return _scheme_to_out(scheme)


def copy_semester_assessment_schemes(
    db: Session, data: AssessmentCopySemesterRequest
) -> AssessmentSchemeBundleOut:
    if data.source_semester_id == data.target_semester_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Source and target semesters must be different.",
        )
    src = resolve_semester(db, data.source_semester_id, create_if_missing=False)
    dst = resolve_semester(db, data.target_semester_id, create_if_missing=False)
    if not src or not dst:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Semester not found")
    ensure_semester_writable(dst)

    src_schemes = (
        db.query(AssessmentScheme)
        .filter(AssessmentScheme.semester_id == src.id, AssessmentScheme.subject_id.is_(None))
        .all()
    )

    # Clear existing non-subject-override schemes on target
    db.query(AssessmentScheme).filter(
        AssessmentScheme.semester_id == dst.id, AssessmentScheme.subject_id.is_(None)
    ).delete()
    db.flush()

    for s in src_schemes:
        copied = AssessmentScheme(
            semester_id=dst.id,
            subject_category=s.subject_category,
            subject_id=None,
            calculation_method=s.calculation_method,
            best_n_count=s.best_n_count,
            final_max_marks=s.final_max_marks,
            rounding_mode=s.rounding_mode,
            min_passing_marks=s.min_passing_marks,
            manual_final_only=s.manual_final_only,
        )
        db.add(copied)
        db.flush()
        for idx, c in enumerate(s.components):
            if c.is_archived:
                continue
            db.add(
                AssessmentComponent(
                    scheme_id=copied.id,
                    name=c.name,
                    component_type=c.component_type,
                    max_marks=c.max_marks,
                    weight=c.weight,
                    is_required=c.is_required,
                    is_included=c.is_included,
                    is_enabled=c.is_enabled,
                    is_archived=False,
                    sort_order=idx,
                )
            )

    db.commit()
    return get_assessment_scheme_bundle(db, dst.id)
