from datetime import datetime
from decimal import Decimal
from typing import Dict, List, Optional, Tuple
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from backend.app.models.models import (
    AssessmentScheme,
    Assignment,
    Exam,
    InternalAssessment,
    Semester,
    SemesterAcademicRecord,
    Subject,
    SubjectResult,
)
from backend.app.services.assessment_scheme_service import (
    ensure_legacy_scheme_if_needed,
    resolve_scheme_for_subject,
)
from backend.app.schemas.performance import (
    GpaTargetSimulatorOut,
    BulkSubjectResultRequest,
    GpaTargetSimulatorRequest,
    InternalAssessmentCreate,
    InternalAssessmentOut,
    InternalAssessmentUpdate,
    InternalExternalPredictorOut,
    InternalExternalPredictorRequest,
    SemesterAcademicRecordOut,
    SemesterAcademicRecordUpsert,
    SemesterPerformanceSummaryOut,
    SubjectInternalBreakdownOut,
    SubjectResultCreate,
    SubjectResultOut,
    SubjectResultUpdate,
)
from backend.app.services.calculators.academic_rules import (
    AcademicRulesConfig,
    lookup_grade_mapping,
    resolve_subject_effective_rules,
    to_decimal,
)
from backend.app.services.calculators.performance_predictor import (
    _deduplicate_cross_semester_attempts,
    compute_semester_performance,
    compute_subject_internal_breakdown,
    parse_subject_override,
    predict_internal_external_outcome,
    resolve_semester_rules,
    simulate_gpa_target,
)
from backend.app.services.semester_service import ensure_semester_writable, resolve_semester


def _result_to_out(res: SubjectResult) -> SubjectResultOut:
    subj = res.subject
    return SubjectResultOut(
        id=res.id,
        semester_id=res.semester_id,
        subject_id=res.subject_id,
        subject_code=subj.code if subj else None,
        subject_name=subj.name if subj else None,
        subject_category=subj.category if subj else None,
        canonical_course_key=res.canonical_course_key,
        linked_previous_result_id=res.linked_previous_result_id,
        attempt_number=res.attempt_number,
        attempt_type=res.attempt_type,
        exam_date=res.exam_date,
        credits=float(res.credits),
        internal_marks_obtained=res.internal_marks_obtained,
        internal_marks_max=res.internal_marks_max,
        external_marks_obtained=res.external_marks_obtained,
        external_marks_max=res.external_marks_max,
        total_marks_obtained=res.total_marks_obtained,
        total_marks_max=res.total_marks_max,
        total_percentage=res.total_percentage,
        grade_letter=res.grade_letter,
        grade_point=res.grade_point,
        is_passed=res.is_passed,
        is_absent=bool(res.is_absent),
        is_official=bool(res.is_official),
        result_status=res.result_status,
        notes=res.notes,
        created_at=res.created_at,
        updated_at=res.updated_at,
    )


def _assessment_to_out(ia: InternalAssessment) -> InternalAssessmentOut:
    subj = ia.subject
    return InternalAssessmentOut(
        id=ia.id,
        semester_id=ia.semester_id,
        subject_id=ia.subject_id,
        subject_code=subj.code if subj else None,
        subject_name=subj.name if subj else None,
        exam_id=ia.exam_id,
        assignment_id=ia.assignment_id,
        component_id=ia.component_id,
        title=ia.title,
        category=ia.category,
        assessment_date=ia.assessment_date,
        max_marks=float(ia.max_marks),
        obtained_marks=ia.obtained_marks,
        weight=ia.weight,
        status=ia.status,
        counts_toward_internal=bool(ia.counts_toward_internal),
        is_official=bool(ia.is_official),
        notes=ia.notes,
        created_at=ia.created_at,
        updated_at=ia.updated_at,
    )


# ===================== ACADEMIC RECORD =====================
def get_semester_academic_record(
    db: Session, semester_id: Optional[int] = None
) -> SemesterAcademicRecordOut:
    sem = resolve_semester(db, semester_id, create_if_missing=False)
    if not sem:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Semester not found")
    rec = (
        db.query(SemesterAcademicRecord)
        .filter(SemesterAcademicRecord.semester_id == sem.id)
        .first()
    )
    if not rec:
        return SemesterAcademicRecordOut(semester_id=sem.id)
    return SemesterAcademicRecordOut.model_validate(rec)


def upsert_semester_academic_record(
    db: Session, semester_id: int, data: SemesterAcademicRecordUpsert
) -> SemesterAcademicRecordOut:
    sem = resolve_semester(db, semester_id)
    ensure_semester_writable(sem)

    rec = (
        db.query(SemesterAcademicRecord)
        .filter(SemesterAcademicRecord.semester_id == sem.id)
        .first()
    )
    if not rec:
        rec = SemesterAcademicRecord(semester_id=sem.id)
        db.add(rec)

    for field, val in data.model_dump().items():
        setattr(rec, field, val)
    rec.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(rec)
    return SemesterAcademicRecordOut.model_validate(rec)


# ===================== SUBJECT RESULTS & ATTEMPT HISTORY =====================
def list_subject_results(
    db: Session,
    semester_id: Optional[int] = None,
    subject_id: Optional[int] = None,
) -> List[SubjectResultOut]:
    sem = resolve_semester(db, semester_id, create_if_missing=False)
    if not sem:
        return []
    q = db.query(SubjectResult).filter(SubjectResult.semester_id == sem.id)
    if subject_id is not None:
        q = q.filter(SubjectResult.subject_id == subject_id)
    rows = q.order_by(SubjectResult.subject_id.asc(), SubjectResult.attempt_number.asc(), SubjectResult.id.asc()).all()
    return [_result_to_out(r) for r in rows]


def _validate_result_marks(obj: SubjectResult) -> None:
    if obj.internal_marks_obtained is not None and obj.internal_marks_max is not None:
        if obj.internal_marks_obtained > obj.internal_marks_max:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="internal_marks_obtained cannot exceed internal_marks_max",
            )
    if obj.external_marks_obtained is not None and obj.external_marks_max is not None:
        if obj.external_marks_obtained > obj.external_marks_max:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="external_marks_obtained cannot exceed external_marks_max",
            )
    if obj.total_marks_obtained is not None and obj.total_marks_max is not None:
        if obj.total_marks_obtained > obj.total_marks_max:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="total_marks_obtained cannot exceed total_marks_max",
            )


def create_subject_result(db: Session, data: SubjectResultCreate) -> SubjectResultOut:
    subject = db.query(Subject).filter(Subject.id == data.subject_id).first()
    if not subject:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    if data.semester_id is not None and data.semester_id != subject.semester_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Subject does not belong to the specified semester.",
        )

    sem = resolve_semester(db, subject.semester_id)
    ensure_semester_writable(sem)

    if data.linked_previous_result_id is not None:
        prev = (
            db.query(SubjectResult)
            .filter(SubjectResult.id == data.linked_previous_result_id)
            .first()
        )
        if not prev:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="linked_previous_result_id not found",
            )

    attempt_num = data.attempt_number
    if attempt_num is None:
        max_existing = (
            db.query(SubjectResult.attempt_number)
            .filter(SubjectResult.subject_id == subject.id)
            .order_by(SubjectResult.attempt_number.desc())
            .first()
        )
        attempt_num = (int(max_existing[0]) + 1) if max_existing else 1

    # Derive total_percentage cleanly if marks provided and total_percentage omitted
    derived_pct = data.total_percentage
    if (
        derived_pct is None
        and data.total_marks_obtained is not None
        and data.total_marks_max is not None
        and data.total_marks_max > 0
    ):
        derived_pct = round(float((data.total_marks_obtained / data.total_marks_max) * 100.0), 3)

    row = SubjectResult(
        semester_id=subject.semester_id,
        subject_id=subject.id,
        canonical_course_key=data.canonical_course_key,
        linked_previous_result_id=data.linked_previous_result_id,
        attempt_number=attempt_num,
        attempt_type=data.attempt_type,
        exam_date=data.exam_date,
        credits=data.credits if data.credits is not None else float(subject.credits),
        internal_marks_obtained=data.internal_marks_obtained,
        internal_marks_max=data.internal_marks_max,
        external_marks_obtained=data.external_marks_obtained,
        external_marks_max=data.external_marks_max,
        total_marks_obtained=data.total_marks_obtained,
        total_marks_max=data.total_marks_max,
        total_percentage=derived_pct,
        grade_letter=data.grade_letter.strip() if data.grade_letter else None,
        grade_point=data.grade_point,
        is_passed=data.is_passed,
        is_absent=data.is_absent,
        is_official=data.is_official,
        result_status=data.result_status,
        notes=data.notes,
    )
    _validate_result_marks(row)
    db.add(row)
    db.commit()
    db.refresh(row)
    return _result_to_out(row)


def update_subject_result(
    db: Session, result_id: int, data: SubjectResultUpdate
) -> SubjectResultOut:
    row = db.query(SubjectResult).filter(SubjectResult.id == result_id).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject result not found")
    sem = resolve_semester(db, row.semester_id)
    ensure_semester_writable(sem)

    update_data = data.model_dump(exclude_unset=True)
    if "linked_previous_result_id" in update_data and update_data["linked_previous_result_id"] is not None:
        if update_data["linked_previous_result_id"] == row.id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Result cannot link to itself.")
        prev = db.query(SubjectResult).filter(SubjectResult.id == update_data["linked_previous_result_id"]).first()
        if not prev:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="linked_previous_result_id not found")

    for field, val in update_data.items():
        if field == "grade_letter" and isinstance(val, str):
            val = val.strip() or None
        setattr(row, field, val)

    _validate_result_marks(row)
    row.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(row)
    return _result_to_out(row)


def delete_subject_result(db: Session, result_id: int) -> None:
    row = db.query(SubjectResult).filter(SubjectResult.id == result_id).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject result not found")
    sem = resolve_semester(db, row.semester_id)
    ensure_semester_writable(sem)
    db.delete(row)
    db.commit()


def _determine_bulk_rule_outcome(
    rules: AcademicRulesConfig,
    subject: Subject,
    grade_letter: Optional[str],
    grade_point: Optional[float],
) -> Optional[bool]:
    resolve_subject_effective_rules(
        rules,
        subject.category or "theory",
        parse_subject_override(subject.rule_override_json),
    )
    mappings = rules.grading_scale.grade_mappings
    if not mappings:
        return None
    if grade_letter:
        matched = lookup_grade_mapping(rules, grade_letter=grade_letter)
        if matched is not None:
            return bool(matched.is_passing)
        return None
    if grade_point is not None:
        gp_matches = [gm for gm in mappings if abs(float(gm.grade_point) - float(grade_point)) <= 1e-6]
        if gp_matches:
            flags = {bool(gm.is_passing) for gm in gp_matches}
            if len(flags) == 1:
                return next(iter(flags))
    return None


def _apply_explicit_outcome(outcome: str) -> tuple[Optional[bool], str]:
    if outcome == "passed":
        return True, "passed"
    if outcome == "failed":
        return False, "failed"
    return None, "pending"


def bulk_save_subject_results(
    db: Session, semester_id: int, data: BulkSubjectResultRequest
) -> List[SubjectResultOut]:
    import math

    sem = resolve_semester(db, semester_id, create_if_missing=False)
    if not sem:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Semester not found")
    ensure_semester_writable(sem)

    rules, _, _ = resolve_semester_rules(sem)
    subjects_by_id = {
        s.id: s
        for s in db.query(Subject).filter(Subject.semester_id == sem.id).all()
    }
    existing_results_by_id = {
        r.id: r
        for r in db.query(SubjectResult).filter(SubjectResult.semester_id == sem.id).all()
    }

    row_errors: List[Dict[str, object]] = []
    resolved_rule_outcomes: Dict[int, Optional[bool]] = {}
    for idx, item in enumerate(data.items):
        if item.subject_id not in subjects_by_id:
            row_errors.append({
                "index": idx,
                "subject_id": item.subject_id,
                "field": "subject_id",
                "message": "Subject does not belong to this semester.",
            })
            continue

        subj = subjects_by_id[item.subject_id]
        existing: Optional[SubjectResult] = None
        if item.result_id is not None:
            existing = existing_results_by_id.get(item.result_id)
            if not existing or existing.subject_id != item.subject_id:
                row_errors.append({
                    "index": idx,
                    "subject_id": item.subject_id,
                    "field": "result_id",
                    "message": "Selected attempt does not belong to this subject and semester.",
                })
                continue

        if item.action == "clear":
            if item.result_id is None:
                row_errors.append({
                    "index": idx,
                    "subject_id": item.subject_id,
                    "field": "result_id",
                    "message": "Clearing a grade requires selecting an existing recorded attempt.",
                })
            continue

        # action == "upsert"
        clean_letter = item.grade_letter.strip() if isinstance(item.grade_letter, str) else None
        if clean_letter == "":
            clean_letter = None
        if item.grade_point is not None:
            if not math.isfinite(item.grade_point) or item.grade_point < 0.0 or item.grade_point > 1000.0:
                row_errors.append({
                    "index": idx,
                    "subject_id": item.subject_id,
                    "field": "grade_point",
                    "message": "Grade points must be between 0 and 1000.",
                })
                continue
        if clean_letter is None and item.grade_point is None:
            row_errors.append({
                "index": idx,
                "subject_id": item.subject_id,
                "field": "grade_letter",
                "message": "Enter a grade letter or grade points, or use Clear to remove a recorded grade.",
            })
            continue

        rule_outcome = _determine_bulk_rule_outcome(rules, subj, clean_letter, item.grade_point)
        resolved_rule_outcomes[idx] = rule_outcome

        if item.outcome is not None and rule_outcome is not None:
            if (item.outcome == "passed" and rule_outcome is False) or (
                item.outcome == "failed" and rule_outcome is True
            ):
                row_errors.append({
                    "index": idx,
                    "subject_id": item.subject_id,
                    "field": "outcome",
                    "message": f"Selected outcome ({item.outcome}) conflicts with configured grading rules.",
                })
                continue

        if existing is not None and item.outcome is None and rule_outcome is not None:
            existing_is_pass: Optional[bool] = (
                True
                if (existing.is_passed is True or existing.result_status == "passed")
                else (
                    False
                    if (existing.is_passed is False or existing.result_status == "failed")
                    else None
                )
            )
            if existing_is_pass is not None and existing_is_pass != rule_outcome:
                row_errors.append({
                    "index": idx,
                    "subject_id": item.subject_id,
                    "field": "outcome",
                    "message": "New grade conflicts with this attempt's existing outcome under configured rules. Select Passed or Failed to resolve.",
                })
                continue

    if row_errors:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "message": row_errors[0]["message"],
                "row_errors": row_errors,
            },
        )

    try:
        max_attempt_by_subject: Dict[int, int] = {}
        for r in existing_results_by_id.values():
            cur_max = max_attempt_by_subject.get(r.subject_id, 0)
            if r.attempt_number > cur_max:
                max_attempt_by_subject[r.subject_id] = r.attempt_number

        for idx, item in enumerate(data.items):
            if item.action == "clear":
                row = existing_results_by_id[item.result_id]  # type: ignore[index]
                row.grade_letter = None
                row.grade_point = None
                row.updated_at = datetime.utcnow()
                continue

            clean_letter = item.grade_letter.strip() if isinstance(item.grade_letter, str) else None
            if clean_letter == "":
                clean_letter = None
            rule_outcome = resolved_rule_outcomes.get(idx)

            if item.result_id is not None:
                row = existing_results_by_id[item.result_id]
                row.grade_letter = clean_letter
                row.grade_point = item.grade_point
                row.is_official = True
                if item.outcome is not None:
                    row.is_passed, row.result_status = _apply_explicit_outcome(item.outcome)
                row.updated_at = datetime.utcnow()
            else:
                subj = subjects_by_id[item.subject_id]
                next_attempt = max_attempt_by_subject.get(subj.id, 0) + 1
                max_attempt_by_subject[subj.id] = next_attempt
                if item.outcome is not None:
                    is_passed_val, status_val = _apply_explicit_outcome(item.outcome)
                elif rule_outcome is True:
                    is_passed_val, status_val = True, "passed"
                elif rule_outcome is False:
                    is_passed_val, status_val = False, "failed"
                else:
                    is_passed_val, status_val = None, "pending"

                row = SubjectResult(
                    semester_id=sem.id,
                    subject_id=subj.id,
                    attempt_number=next_attempt,
                    attempt_type="regular",
                    credits=float(subj.credits),
                    grade_letter=clean_letter,
                    grade_point=item.grade_point,
                    is_passed=is_passed_val,
                    is_absent=False,
                    is_official=True,
                    result_status=status_val,
                )
                db.add(row)

        db.commit()
    except Exception:
        db.rollback()
        raise

    return list_subject_results(db, semester_id=sem.id)


# ===================== INTERNAL ASSESSMENTS =====================
def list_internal_assessments(
    db: Session,
    semester_id: Optional[int] = None,
    subject_id: Optional[int] = None,
) -> List[InternalAssessmentOut]:
    sem = resolve_semester(db, semester_id, create_if_missing=False)
    if not sem:
        return []
    q = db.query(InternalAssessment).filter(InternalAssessment.semester_id == sem.id)
    if subject_id is not None:
        q = q.filter(InternalAssessment.subject_id == subject_id)
    rows = q.order_by(
        InternalAssessment.subject_id.asc(),
        InternalAssessment.assessment_date.asc().nullslast(),
        InternalAssessment.id.asc(),
    ).all()
    return [_assessment_to_out(r) for r in rows]


def _validate_assessment_links(
    db: Session,
    subject: Subject,
    exam_id: Optional[int],
    assignment_id: Optional[int],
) -> None:
    if exam_id is not None:
        exam = db.query(Exam).filter(Exam.id == exam_id).first()
        if not exam or exam.subject_id != subject.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Linked exam does not belong to this subject.",
            )
    if assignment_id is not None:
        assign = db.query(Assignment).filter(Assignment.id == assignment_id).first()
        if not assign or assign.subject_id != subject.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Linked assignment does not belong to this subject.",
            )


def create_internal_assessment(
    db: Session, data: InternalAssessmentCreate
) -> InternalAssessmentOut:
    subject = db.query(Subject).filter(Subject.id == data.subject_id).first()
    if not subject:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    if data.semester_id is not None and data.semester_id != subject.semester_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Subject does not belong to the specified semester.",
        )

    sem = resolve_semester(db, subject.semester_id)
    ensure_semester_writable(sem)
    _validate_assessment_links(db, subject, data.exam_id, data.assignment_id)

    row = InternalAssessment(
        semester_id=subject.semester_id,
        subject_id=subject.id,
        exam_id=data.exam_id,
        assignment_id=data.assignment_id,
        component_id=data.component_id,
        title=data.title.strip(),
        category=data.category,
        assessment_date=data.assessment_date,
        max_marks=data.max_marks,
        obtained_marks=data.obtained_marks,
        weight=data.weight,
        status=data.status,
        counts_toward_internal=data.counts_toward_internal,
        is_official=data.is_official,
        notes=data.notes,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _assessment_to_out(row)


def update_internal_assessment(
    db: Session, assessment_id: int, data: InternalAssessmentUpdate
) -> InternalAssessmentOut:
    row = db.query(InternalAssessment).filter(InternalAssessment.id == assessment_id).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Internal assessment not found")
    sem = resolve_semester(db, row.semester_id)
    ensure_semester_writable(sem)

    update_data = data.model_dump(exclude_unset=True)
    new_exam = update_data.get("exam_id", row.exam_id)
    new_assign = update_data.get("assignment_id", row.assignment_id)
    _validate_assessment_links(db, row.subject, new_exam, new_assign)

    new_max = update_data.get("max_marks", row.max_marks)
    new_obt = update_data.get("obtained_marks", row.obtained_marks)
    if new_obt is not None and new_obt > new_max:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="obtained_marks cannot exceed max_marks",
        )

    for field, val in update_data.items():
        if field == "title" and isinstance(val, str):
            val = val.strip()
        setattr(row, field, val)
    row.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(row)
    return _assessment_to_out(row)


def delete_internal_assessment(db: Session, assessment_id: int) -> None:
    row = db.query(InternalAssessment).filter(InternalAssessment.id == assessment_id).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Internal assessment not found")
    sem = resolve_semester(db, row.semester_id)
    ensure_semester_writable(sem)
    db.delete(row)
    db.commit()


# ===================== SUMMARY, BREAKDOWNS & PREDICTORS =====================
def get_semester_internal_breakdowns(
    db: Session, semester_id: Optional[int] = None
) -> List[SubjectInternalBreakdownOut]:
    sem = resolve_semester(db, semester_id, create_if_missing=False)
    if not sem:
        return []
    ensure_legacy_scheme_if_needed(db, sem.id)
    schemes = db.query(AssessmentScheme).filter(AssessmentScheme.semester_id == sem.id).all()
    rules, _, _ = resolve_semester_rules(sem)
    subjects = db.query(Subject).filter(Subject.semester_id == sem.id).order_by(Subject.name.asc()).all()
    assessments = db.query(InternalAssessment).filter(InternalAssessment.semester_id == sem.id).all()
    results = (
        db.query(SubjectResult)
        .filter(SubjectResult.semester_id == sem.id)
        .order_by(SubjectResult.attempt_number.desc(), SubjectResult.id.desc())
        .all()
    )

    assess_by_subj: Dict[int, List[InternalAssessment]] = {}
    for ia in assessments:
        assess_by_subj.setdefault(ia.subject_id, []).append(ia)

    official_res_by_subj: Dict[int, SubjectResult] = {}
    for r in results:
        if r.subject_id not in official_res_by_subj and r.internal_marks_obtained is not None:
            official_res_by_subj[r.subject_id] = r

    out = []
    for s in subjects:
        src, scheme_obj = resolve_scheme_for_subject(schemes, s)
        out.append(
            compute_subject_internal_breakdown(
                rules,
                s,
                assess_by_subj.get(s.id, []),
                official_res_by_subj.get(s.id),
                scheme=scheme_obj,
                scheme_source=src,
            )
        )
    return out


def get_semester_performance_summary(
    db: Session, semester_id: Optional[int] = None
) -> SemesterPerformanceSummaryOut:
    sem = resolve_semester(db, semester_id, create_if_missing=False)
    if not sem:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Semester not found")
    all_sems = db.query(Semester).all()
    return compute_semester_performance(sem, all_sems)


def run_internal_external_predictor(
    db: Session, req: InternalExternalPredictorRequest
) -> InternalExternalPredictorOut:
    subject = db.query(Subject).filter(Subject.id == req.subject_id).first()
    if not subject:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    sem = resolve_semester(db, subject.semester_id)
    rules, _, _ = resolve_semester_rules(sem)
    schemes = db.query(AssessmentScheme).filter(AssessmentScheme.semester_id == sem.id).all()
    src, scheme_obj = resolve_scheme_for_subject(schemes, subject)
    assessments = (
        db.query(InternalAssessment)
        .filter(InternalAssessment.subject_id == subject.id)
        .all()
    )
    latest_res = (
        db.query(SubjectResult)
        .filter(SubjectResult.subject_id == subject.id)
        .order_by(SubjectResult.attempt_number.desc(), SubjectResult.id.desc())
        .first()
    )
    return predict_internal_external_outcome(
        rules,
        subject,
        assessments,
        req,
        official_result=latest_res,
        scheme=scheme_obj,
        scheme_source=src,
    )


def run_gpa_target_simulator(
    db: Session, req: GpaTargetSimulatorRequest
) -> GpaTargetSimulatorOut:
    sem = resolve_semester(db, req.semester_id)
    all_sems = db.query(Semester).all()
    ordered_sems = sorted(
        all_sems,
        key=lambda s: (s.semester_number if s.semester_number is not None else 999, s.id),
    )
    target_idx = next((i for i, s in enumerate(ordered_sems) if s.id == sem.id), 0)
    prior_sems = ordered_sems[:target_idx]

    rules, _, _ = resolve_semester_rules(sem)
    prior_summary = compute_semester_performance(sem, all_sems)

    # Calculate prior_total_points and prior_total_credits cleanly across semesters BEFORE target_sem
    prior_results: List[SubjectResult] = []
    hist_pts = Decimal("0")
    hist_cred = Decimal("0")
    for s in prior_sems:
        if s.subject_results:
            prior_results.extend(s.subject_results)
        else:
            rec = s.academic_record
            if rec and rec.official_gpa is not None and rec.official_earned_credits is not None and rec.official_earned_credits > 0:
                c = to_decimal(rec.official_earned_credits)
                hist_cred += c
                hist_pts += c * to_decimal(rec.official_gpa)

    dedup_prior, _ = _deduplicate_cross_semester_attempts(prior_results, rules.repeated_subject_policy)
    res_pts = Decimal("0")
    res_cred = Decimal("0")
    for r in dedup_prior:
        s_obj = r.subject
        s_rules, _, _ = resolve_semester_rules(
            next((sm for sm in prior_sems if sm.id == r.semester_id), sem)
        )
        eff = resolve_subject_effective_rules(
            s_rules,
            s_obj.category if s_obj and s_obj.category else "theory",
            parse_subject_override(s_obj.rule_override_json) if s_obj else None,
        )
        cred = to_decimal(r.credits)
        if not eff.is_credit_bearing or cred <= Decimal("0"):
            continue
        mapping = lookup_grade_mapping(s_rules, r.grade_letter, r.total_percentage)
        gp: Optional[Decimal] = (
            to_decimal(mapping.grade_point)
            if mapping is not None
            else (to_decimal(r.grade_point) if r.grade_point is not None else None)
        )
        if gp is None or r.is_absent or r.result_status in ("pending", "incomplete"):
            continue
        res_cred += cred
        res_pts += cred * gp

    return simulate_gpa_target(
        rules,
        prior_summary,
        hist_pts + res_pts,
        hist_cred + res_cred,
        req,
    )
