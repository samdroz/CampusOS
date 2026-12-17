from typing import List, Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.security import verify_csrf_protection
from backend.app.schemas.performance import (
    AssessmentCopySemesterRequest,
    AssessmentImpactCheckOut,
    AssessmentSchemeBundleOut,
    AssessmentSchemeOut,
    AssessmentSchemeUpsert,
    AssessmentTemplateSaveRequest,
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
from backend.app.services.assessment_scheme_service import (
    check_assessment_scheme_impact,
    copy_semester_assessment_schemes,
    delete_assessment_scheme,
    get_assessment_scheme_bundle,
    save_custom_assessment_template,
    upsert_assessment_scheme,
)
from backend.app.services.performance_service import (
    create_internal_assessment,
    create_subject_result,
    delete_internal_assessment,
    bulk_save_subject_results,
    delete_subject_result,
    get_semester_academic_record,
    get_semester_internal_breakdowns,
    get_semester_performance_summary,
    list_internal_assessments,
    list_subject_results,
    run_gpa_target_simulator,
    run_internal_external_predictor,
    update_internal_assessment,
    update_subject_result,
    upsert_semester_academic_record,
)

router = APIRouter(prefix="/performance", tags=["Academic Performance & Internal Marks"])


@router.get("/semesters/{semester_id}/summary", response_model=SemesterPerformanceSummaryOut)
def get_performance_summary(semester_id: int, db: Session = Depends(get_db)):
    return get_semester_performance_summary(db, semester_id=semester_id)


@router.get("/semesters/{semester_id}/record", response_model=SemesterAcademicRecordOut)
def get_academic_record(semester_id: int, db: Session = Depends(get_db)):
    return get_semester_academic_record(db, semester_id=semester_id)


@router.put(
    "/semesters/{semester_id}/record",
    response_model=SemesterAcademicRecordOut,
    dependencies=[Depends(verify_csrf_protection)],
)
def put_academic_record(
    semester_id: int,
    data: SemesterAcademicRecordUpsert,
    db: Session = Depends(get_db),
):
    return upsert_semester_academic_record(db, semester_id, data)


@router.get("/results", response_model=List[SubjectResultOut])
def get_subject_results(
    semester_id: Optional[int] = Query(None),
    subject_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    return list_subject_results(db, semester_id=semester_id, subject_id=subject_id)


@router.post(
    "/results",
    response_model=SubjectResultOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf_protection)],
)
def post_subject_result(
    data: SubjectResultCreate,
    db: Session = Depends(get_db),
):
    return create_subject_result(db, data)


@router.put(
    "/results/{result_id}",
    response_model=SubjectResultOut,
    dependencies=[Depends(verify_csrf_protection)],
)
def put_subject_result(
    result_id: int,
    data: SubjectResultUpdate,
    db: Session = Depends(get_db),
):
    return update_subject_result(db, result_id, data)


@router.delete(
    "/results/{result_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_csrf_protection)],
)
def delete_result(result_id: int, db: Session = Depends(get_db)):
    delete_subject_result(db, result_id)
    return None


@router.post(
    "/semesters/{semester_id}/results/bulk",
    response_model=List[SubjectResultOut],
    dependencies=[Depends(verify_csrf_protection)],
)
def bulk_save_results(
    semester_id: int,
    data: BulkSubjectResultRequest,
    db: Session = Depends(get_db),
):
    return bulk_save_subject_results(db, semester_id, data)


@router.get("/assessments", response_model=List[InternalAssessmentOut])
def get_internal_assessments(
    semester_id: Optional[int] = Query(None),
    subject_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    return list_internal_assessments(db, semester_id=semester_id, subject_id=subject_id)


@router.post(
    "/assessments",
    response_model=InternalAssessmentOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf_protection)],
)
def post_internal_assessment(
    data: InternalAssessmentCreate,
    db: Session = Depends(get_db),
):
    return create_internal_assessment(db, data)


@router.put(
    "/assessments/{assessment_id}",
    response_model=InternalAssessmentOut,
    dependencies=[Depends(verify_csrf_protection)],
)
def put_internal_assessment(
    assessment_id: int,
    data: InternalAssessmentUpdate,
    db: Session = Depends(get_db),
):
    return update_internal_assessment(db, assessment_id, data)


@router.delete(
    "/assessments/{assessment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_csrf_protection)],
)
def delete_assessment(assessment_id: int, db: Session = Depends(get_db)):
    delete_internal_assessment(db, assessment_id)
    return None


@router.get("/semesters/{semester_id}/internal-breakdowns", response_model=List[SubjectInternalBreakdownOut])
def get_internal_breakdowns(semester_id: int, db: Session = Depends(get_db)):
    return get_semester_internal_breakdowns(db, semester_id=semester_id)


@router.get("/assessment-schemes", response_model=AssessmentSchemeBundleOut)
def get_assessment_schemes(
    semester_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    return get_assessment_scheme_bundle(db, semester_id=semester_id)


@router.post(
    "/assessment-schemes/impact-check",
    response_model=AssessmentImpactCheckOut,
    dependencies=[Depends(verify_csrf_protection)],
)
def post_assessment_scheme_impact_check(
    data: AssessmentSchemeUpsert,
    db: Session = Depends(get_db),
):
    return check_assessment_scheme_impact(db, data)


@router.put(
    "/assessment-schemes",
    response_model=AssessmentSchemeOut,
    dependencies=[Depends(verify_csrf_protection)],
)
def put_assessment_scheme(
    data: AssessmentSchemeUpsert,
    db: Session = Depends(get_db),
):
    return upsert_assessment_scheme(db, data)


@router.delete(
    "/assessment-schemes/{scheme_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_csrf_protection)],
)
def remove_assessment_scheme(
    scheme_id: int,
    db: Session = Depends(get_db),
):
    delete_assessment_scheme(db, scheme_id)
    return None


@router.post(
    "/assessment-schemes/templates",
    response_model=AssessmentSchemeOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf_protection)],
)
def post_assessment_template(
    data: AssessmentTemplateSaveRequest,
    db: Session = Depends(get_db),
):
    return save_custom_assessment_template(db, data)


@router.post(
    "/assessment-schemes/copy-semester",
    response_model=AssessmentSchemeBundleOut,
    dependencies=[Depends(verify_csrf_protection)],
)
def post_copy_semester_schemes(
    data: AssessmentCopySemesterRequest,
    db: Session = Depends(get_db),
):
    return copy_semester_assessment_schemes(db, data)


@router.post(
    "/predict/exam",
    response_model=InternalExternalPredictorOut,
    dependencies=[Depends(verify_csrf_protection)],
)
def predict_exam_marks(
    req: InternalExternalPredictorRequest,
    db: Session = Depends(get_db),
):
    return run_internal_external_predictor(db, req)


@router.post(
    "/predict/gpa-target",
    response_model=GpaTargetSimulatorOut,
    dependencies=[Depends(verify_csrf_protection)],
)
def simulate_gpa_cgpa_target(
    req: GpaTargetSimulatorRequest,
    db: Session = Depends(get_db),
):
    return run_gpa_target_simulator(db, req)
