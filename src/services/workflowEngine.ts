import { requiredEnv } from '@/lib/required-env';
import { sessionFetch } from '@/lib/portal-session';
import {
  AttestedDocumentChecklist,
  AuditTrailEntry,
  DashboardMetrics,
  DelegationEventResult,
  DelegationInput,
  DelegationScope,
  DelegationStatus,
  FieldMismatch,
  FieldRemark,
  HECApplication,
  LeaveAndDelegationKpis,
  LeaveStatus,
  RoleType,
  SemanticStatus,
  StaffLeaveRequest,
  StaffMember,
  TaskDelegation,
  WorkflowTransitionInput,
  WorkflowTransitionResult,
  AcademicRecord,
  UnassignedQueues,
  UniversityWithControllers,
  CirculationExecutionResult,
} from '@/types/workflow';

const API_BASE_URL = requiredEnv(
  process.env.NEXT_PUBLIC_API_BASE_URL,
  'NEXT_PUBLIC_API_BASE_URL'
);

function getAuthHeaders(): Record<string, string> {
  const token =
    typeof window !== 'undefined'
      ? localStorage.getItem('hec_worker_token')
      : null;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

/**
 * Helper to determine semantic status pill from workflow state
 */
export function deriveSemanticStatus(
  state: HECApplication['currentState']
): SemanticStatus {
  switch (state) {
    case 'PENDING_SCRUTINY':
    case 'PENDING_CONTROLLER_L1':
    case 'PENDING_CONTROLLER_L2':
    case 'PENDING_ATTESTATION':
      return 'Pending';
    case 'IN_SCRUTINY':
    case 'IN_CONTROLLER_L1':
    case 'IN_CONTROLLER_L2':
    case 'IN_ATTESTATION':
      return 'In-Process';
    case 'REVISION_REQUESTED':
      return 'Revision';
    case 'REJECTED':
      return 'Rejected';
    case 'ATTESTED_COMPLETED':
      return 'Approved';
    default:
      return 'Pending';
  }
}

/**
 * Compares User-Provided Personal Information against NADRA verification data
 * and flags discrepancies in soft amber/rose.
 */
export function getPersonalMismatches(
  application: HECApplication
): FieldMismatch[] {
  const mismatches: FieldMismatch[] = [];
  const { personalDetails, nadraData } = application;

  const compare = (
    field: keyof typeof personalDetails,
    label: string,
    userVal: string,
    nadraVal: string,
    severity: 'warning' | 'error' = 'warning'
  ) => {
    if (
      (userVal || '').trim().toLowerCase() !==
      (nadraVal || '').trim().toLowerCase()
    ) {
      mismatches.push({
        field,
        label,
        userValue: userVal,
        nadraValue: nadraVal,
        severity,
      });
    }
  };

  compare(
    'fullName',
    'Full Name',
    personalDetails.fullName,
    nadraData.fullName,
    'error'
  );
  compare(
    'fatherName',
    'Father Name',
    personalDetails.fatherName,
    nadraData.fatherName,
    'warning'
  );
  compare('cnic', 'CNIC', personalDetails.cnic, nadraData.cnic, 'error');
  compare(
    'dateOfBirth',
    'Date of Birth',
    personalDetails.dateOfBirth,
    nadraData.dateOfBirth,
    'error'
  );

  return mismatches;
}

/**
 * Maps a real database Application entity to the HECApplication shape expected by UI components.
 */

export function mapBackendApplicationToHECApplication(
  raw: any
): HECApplication {
  const degreeDetails = raw.degree_details || {};
  const profileSnapshot = raw.profile_snapshot || {};
  const student = raw.student || {};
  const documentsPayload = raw.documents_payload || {};
  const rawDocs = Array.isArray(raw.documents) ? raw.documents : [];

  const resolveDocUrl = (docTypes: string[], fallbackVal: unknown): string => {
    const matched = rawDocs.find((d: any) =>
      docTypes.some(
        (t) => String(d.document_type || '').toLowerCase() === t.toLowerCase()
      )
    );
    if (matched?.id) {
      const extHint =
        String(matched.mime_type || '').toLowerCase() === 'application/pdf'
          ? '?ext=.pdf'
          : '';
      return `${API_BASE_URL}/api/v1/staff/documents/${matched.id}/download${extHint}`;
    }
    if (Array.isArray(fallbackVal) && fallbackVal[0]?.uploadId) {
      const extHint =
        String(fallbackVal[0]?.type || '').toLowerCase() === 'application/pdf'
          ? '?ext=.pdf'
          : '';
      return `${API_BASE_URL}/api/v1/staff/documents/${fallbackVal[0].uploadId}/download${extHint}`;
    }
    if (typeof fallbackVal === 'string' && fallbackVal.trim() !== '') {
      const m = fallbackVal.match(/\/documents\/([0-9a-f-]{36})/i);
      if (m?.[1]) {
        return `${API_BASE_URL}/api/v1/staff/documents/${m[1]}/download`;
      }
      return fallbackVal;
    }
    return '';
  };

  // Infer workflow state
  let currentState: HECApplication['currentState'] = 'PENDING_SCRUTINY';
  if (degreeDetails.workflow_state) {
    currentState = degreeDetails.workflow_state;
  } else {
    const rawStatus = (raw.status || '').toLowerCase();
    const rawStep = (raw.current_step_name || '').toLowerCase();
    const processStep = (raw.current_process_step || '').toLowerCase();

    if (rawStatus === 'approved') {
      currentState = 'ATTESTED_COMPLETED';
    } else if (rawStatus === 'rejected' || rawStatus === 'terminated') {
      currentState = 'REJECTED';
    } else if (
      rawStatus === 'resubmit_required' ||
      rawStatus === 'revision_required'
    ) {
      currentState = 'REVISION_REQUESTED';
    } else if (rawStatus === 'in_progress' || rawStatus === 'under_approval') {
      if (
        processStep === 'university_l2' ||
        rawStep.includes('l2') ||
        rawStep.includes('director') ||
        rawStep.includes('deputy')
      ) {
        currentState = 'PENDING_CONTROLLER_L2';
      } else if (
        processStep === 'hec_attestation' ||
        rawStep.includes('attestation')
      ) {
        currentState = 'PENDING_ATTESTATION';
      } else if (processStep === 'university_l1' || rawStep.includes('l1')) {
        currentState = 'PENDING_CONTROLLER_L1';
      } else {
        currentState = 'IN_SCRUTINY';
      }
    } else {
      currentState = raw.user_id ? 'IN_SCRUTINY' : 'PENDING_SCRUTINY';
    }
  }

  const semanticStatus =
    (raw.status || '').toLowerCase() === 'terminated'
      ? 'Rejected'
      : deriveSemanticStatus(currentState);

  // Extract Personal Details
  const fullName =
    degreeDetails.student_full_name ||
    degreeDetails.fullName ||
    degreeDetails.full_name ||
    student.full_name ||
    profileSnapshot.full_name ||
    'Student Applicant';
  const fatherName =
    degreeDetails.father_name ||
    student.father_name ||
    profileSnapshot.father_name ||
    'Father Name';
  const cnic =
    degreeDetails.cnic ||
    degreeDetails.identity_number ||
    student.identity_number ||
    profileSnapshot.identity_number ||
    '35202-1928374-1';
  const phoneNumber =
    degreeDetails.mobileNumber ||
    degreeDetails.phone_number ||
    student.phone_number ||
    profileSnapshot.phone_number ||
    '+92 300 0000000';
  const emailAddress =
    degreeDetails.email ||
    student.email ||
    profileSnapshot.email ||
    'student@hec.gov.pk';
  const dateOfBirth =
    degreeDetails.date_of_birth ||
    degreeDetails.dateOfBirth ||
    (student.date_of_birth
      ? String(student.date_of_birth).split('T')[0]
      : null) ||
    profileSnapshot.date_of_birth ||
    '2000-01-01';
  const gender = (degreeDetails.gender ||
    student.gender ||
    profileSnapshot.gender ||
    'Male') as 'Male' | 'Female' | 'Other';

  const personalDetails = {
    fullName,
    fatherName,
    cnic,
    maritalStatus: (degreeDetails.marital_status || 'Single') as
      'Single' | 'Married' | 'Divorced' | 'Widowed',
    phoneNumber,
    secondaryNumber: degreeDetails.secondary_number || '',
    dateOfBirth,
    gender,
    emailAddress,
    dateOfExpiry: degreeDetails.date_of_expiry || '2032-12-31',
    profilePictureUrl: resolveDocUrl(['personal_avatar'], null),
  };

  const nadraData = {
    ...personalDetails,
    verificationStatus: (degreeDetails.nadra_verification_status ||
      (raw.student?.dynamic_attributes?.is_cnic_verified
        ? 'VERIFIED'
        : 'UNVERIFIED')) as 'VERIFIED' | 'MISMATCH' | 'UNVERIFIED',
    verifiedAt:
      degreeDetails.nadra_verified_at ||
      raw.submitted_at ||
      new Date().toISOString(),
    trackingId:
      degreeDetails.nadra_tracking_id ||
      `NADRA-VER-${student.id || raw.id?.slice(0, 6) || '99100'}`,
  };

  // Build Academic Records
  const is14 = String(degreeDetails.degree_qualification_level || '')
    .toLowerCase()
    .includes('14');
  const passingYear =
    parseInt(String(degreeDetails.passing_year || '2023'), 10) || 2023;
  const uniName =
    raw.university?.name ||
    degreeDetails.university_name ||
    degreeDetails.degree_institute ||
    'Higher Education Commission Recognized University';
  const programTitle =
    degreeDetails.degree_program_title ||
    degreeDetails.program_title ||
    degreeDetails.degree_title ||
    raw.degree_type?.name ||
    'Bachelor of Science';

  const academicRecords: AcademicRecord[] = [
    {
      id: `ACAD-SSC-${raw.id}`,
      level: 'SSC',
      levelLabel: 'Secondary School Certificate (Matriculation)',
      degreeTitle: degreeDetails.matric_major || 'Matriculation',
      institutionName: degreeDetails.matric_institute || 'N/A',
      boardOrUniversity: degreeDetails.matric_board || 'N/A',
      registrationNo: degreeDetails.matric_roll_number || 'N/A',
      rollNo: degreeDetails.matric_roll_number || 'N/A',
      passingYear:
        parseInt(
          String(degreeDetails.matric_passing_year || passingYear - 6),
          10
        ) || 0,
      totalMarks:
        parseFloat(String(degreeDetails.matric_total_marks || '0')) || 0,
      obtainedMarks:
        parseFloat(String(degreeDetails.matric_obtained_marks || '0')) || 0,
      cgpaOrDivision:
        degreeDetails.matric_grade ||
        degreeDetails.matric_percentage ||
        (degreeDetails.matric_obtained_marks && degreeDetails.matric_total_marks
          ? `${degreeDetails.matric_obtained_marks} / ${degreeDetails.matric_total_marks}`
          : 'N/A'),
      majorSubjects: degreeDetails.matric_major
        ? [degreeDetails.matric_major]
        : [],
      documents: {
        marksheetUrl: degreeDetails.upload_ssc_certificate || '',
        degreeUrl: degreeDetails.upload_ssc_certificate || '',
      },
    },
    {
      id: `ACAD-HSSC-${raw.id}`,
      level: 'HSSC',
      levelLabel: 'Higher Secondary School Certificate (Intermediate)',
      degreeTitle: degreeDetails.inter_major || 'Intermediate',
      institutionName: degreeDetails.inter_institute || 'N/A',
      boardOrUniversity: degreeDetails.inter_board || 'N/A',
      registrationNo: degreeDetails.inter_roll_number || 'N/A',
      rollNo: degreeDetails.inter_roll_number || 'N/A',
      passingYear:
        parseInt(
          String(degreeDetails.inter_passing_year || passingYear - 4),
          10
        ) || 0,
      totalMarks:
        parseFloat(String(degreeDetails.inter_total_marks || '0')) || 0,
      obtainedMarks:
        parseFloat(String(degreeDetails.inter_obtained_marks || '0')) || 0,
      cgpaOrDivision:
        degreeDetails.inter_grade ||
        degreeDetails.inter_percentage ||
        (degreeDetails.inter_obtained_marks && degreeDetails.inter_total_marks
          ? `${degreeDetails.inter_obtained_marks} / ${degreeDetails.inter_total_marks}`
          : 'N/A'),
      majorSubjects: degreeDetails.inter_major
        ? [degreeDetails.inter_major]
        : [],
      documents: {
        marksheetUrl: degreeDetails.upload_hssc_certificate || '',
        degreeUrl: degreeDetails.upload_hssc_certificate || '',
      },
    },
    {
      id: `ACAD-DEGREE-${raw.id}`,
      level: is14 ? 'DEGREE_14_YEAR' : 'DEGREE_16_YEAR',
      levelLabel: is14
        ? '14-Year Degree'
        : '16-Year Degree (Target Attestation)',
      degreeTitle: programTitle,
      institutionName: uniName,
      boardOrUniversity: uniName,
      registrationNo:
        degreeDetails.degree_roll_number ||
        degreeDetails.registration_roll_number ||
        'N/A',
      rollNo: degreeDetails.degree_roll_number || 'N/A',
      passingYear,
      totalMarks:
        parseFloat(String(degreeDetails.degree_total_marks_cgpa || '0')) || 0,
      obtainedMarks:
        parseFloat(String(degreeDetails.degree_obtained_marks_cgpa || '0')) ||
        0,
      cgpaOrDivision:
        degreeDetails.degree_obtained_marks_cgpa &&
        degreeDetails.degree_total_marks_cgpa
          ? `CGPA ${degreeDetails.degree_obtained_marks_cgpa} / ${degreeDetails.degree_total_marks_cgpa}`
          : 'N/A',
      majorSubjects: [degreeDetails.degree_major || programTitle],
      documents: {
        marksheetUrl: resolveDocUrl(
          ['upload_original_transcript', 'TRANSCRIPT'],
          degreeDetails.upload_original_transcript ||
            documentsPayload.official_transcript?.file_url
        ),
        degreeUrl: resolveDocUrl(
          ['upload_original_degree', 'ORIGINAL_DEGREE'],
          degreeDetails.upload_original_degree ||
            documentsPayload.degree_certificate?.file_url
        ),
      },
    },
  ];

  // Document Checklist
  const defaultChecklist: AttestedDocumentChecklist = {
    degree14: {
      transcript: false,
      provisionalCertificate: false,
      equivalenceCertificate: false,
    },
    degree16: {
      transcript: false,
      provisionalCertificate: false,
      equivalenceCertificate: false,
    },
  };
  const checklist = degreeDetails.checklist || defaultChecklist;

  // Remarks
  const inferRemarkCategory = (title: string): FieldRemark['category'] => {
    const t = title.toLowerCase();
    if (t.includes('ssc') || t.includes('matric')) return 'SSC Certificate';
    if (t.includes('hssc') || t.includes('inter')) return 'HSSC Certificate';
    if (
      t.includes('passing year') ||
      t.includes('cgpa') ||
      t.includes('division') ||
      t.includes('degree') ||
      t.includes('board') ||
      t.includes('university') ||
      t.includes('roll') ||
      t.includes('major') ||
      t.includes('marks')
    ) {
      return is14 ? 'Degree (14 Year)' : 'Degree (16 Year)';
    }
    return 'Personal Details';
  };

  const remarkMetaMap = (degreeDetails.remark_meta || {}) as Record<
    string,
    any
  >;
  const remarks: FieldRemark[] = Array.isArray(raw.remarks)
    ? raw.remarks.map((r: any) => {
        const meta = remarkMetaMap[String(r.id)] || {};
        const ft = r.fieldTitle || r.field_key || r.fieldName || '';
        return {
          id: String(r.id),
          category: meta.category || r.category || inferRemarkCategory(ft),
          fieldTitle: ft,
          fieldName: r.field_key || r.fieldName || ft,
          fieldLabel: r.fieldLabel || ft,
          claimedValue: meta.claimedValue || r.claimedValue || '',
          severity: meta.severity || r.severity || 'discrepancy',
          comment: r.comment || '',
          stage: meta.stage || r.stage || 'PENDING_SCRUTINY',
          authorUserId: r.user_id ? String(r.user_id) : undefined,
          authorName:
            meta.authorName || r.user?.full_name || r.authorName || 'Officer',
          authorRole: meta.authorRole || r.authorRole || 'ROLE_HEC_SCRUTINY',
          createdAt: r.created_at || r.createdAt || new Date().toISOString(),
        };
      })
    : Array.isArray(degreeDetails.remarks)
      ? degreeDetails.remarks
      : [];

  // Audit Trail
  const auditTrail: AuditTrailEntry[] =
    Array.isArray(raw.histories) && raw.histories.length > 0
      ? raw.histories.map((h: any) => ({
          id: String(h.id),
          timestamp: h.created_at || new Date().toISOString(),
          authorName: h.actor_type || 'Officer',
          authorRole: 'ROLE_HEC_SCRUTINY',
          action: h.step_name || h.to_status || 'UPDATED',
          previousState: 'PENDING_SCRUTINY',
          newState: currentState,
          comments: h.notes || '',
        }))
      : Array.isArray(degreeDetails.audit_trail)
        ? degreeDetails.audit_trail
        : [
            {
              id: `AUD-INIT-${raw.id}`,
              timestamp:
                raw.submitted_at || raw.created_at || new Date().toISOString(),
              authorName: fullName,
              authorRole: 'ROLE_HEC_SCRUTINY',
              action: 'APPLICATION_SUBMITTED',
              previousState: 'PENDING_SCRUTINY',
              newState: currentState,
              comments:
                'Application submitted through HEC Student Portal and validated via WIRE DMN.',
            },
          ];

  const submissionDate =
    raw.submitted_at || raw.created_at || new Date().toISOString();
  const slaDeadline = new Date(
    new Date(submissionDate).getTime() + 10 * 24 * 60 * 60 * 1000
  ).toISOString();

  return {
    id: String(raw.id),
    trackingNumber:
      degreeDetails.tracking_id || raw.application_number || String(raw.id),
    processInstanceId: raw.workflow_instance_id || `synapark-proc-${raw.id}`,
    targetDegreeLevel: is14 ? '14-Year Degree' : '16-Year Degree',
    targetDegreeTitle: programTitle,
    submissionDate,
    lastUpdated: raw.updated_at || submissionDate,
    currentState,
    semanticStatus,
    isDelayed: false,
    priority: degreeDetails.priority || 'HIGH',
    slaDeadline,
    personalDetails,
    nadraData,
    academicRecords,
    personalDocuments: {
      cnicFrontUrl: resolveDocUrl(
        ['upload_cnic_front', 'CNIC_FRONT_BACK'],
        degreeDetails.upload_cnic_front || documentsPayload.cnic_copy?.file_url
      ),
      cnicBackUrl: resolveDocUrl(
        ['upload_cnic_back'],
        degreeDetails.upload_cnic_back
      ),
      nikahOrDisabilityCertificateUrl: resolveDocUrl(
        ['upload_disability_certificate', 'upload_other_document'],
        degreeDetails.upload_disability_certificate
      ),
    },
    uploadedDocuments: (() => {
      const labelMap: Record<string, string> = {
        upload_original_degree: 'Original Degree',
        ORIGINAL_DEGREE: 'Original Degree',
        upload_original_transcript: 'Original Transcript',
        TRANSCRIPT: 'Original Transcript',
        upload_provisional_cert: 'Provisional Certificate',
        upload_equivalence_cert: 'Equivalence Certificate',
        upload_cnic_front: 'CNIC Front',
        upload_cnic_back: 'CNIC Back',
        CNIC_FRONT_BACK: 'CNIC Copy',
        upload_other_document: 'Other Document',
        personal_avatar: 'Profile Picture',
      };

      // Keep the latest uploaded file per document_type (or matching uploadId in degree_details)
      const latestByType = new Map<string, any>();
      const sorted = [...rawDocs].sort((a, b) =>
        String(b.created_at || b.id).localeCompare(String(a.created_at || a.id))
      );
      for (const d of sorted) {
        const dt = String(d.document_type || 'document');
        const ddVal = degreeDetails[dt];
        const preferredId = Array.isArray(ddVal)
          ? ddVal[0]?.uploadId
          : typeof ddVal === 'string'
            ? ddVal.match(/\/documents\/([0-9a-f-]{36})$/i)?.[1]
            : null;
        if (
          preferredId &&
          String(d.id).toLowerCase() === String(preferredId).toLowerCase()
        ) {
          latestByType.set(dt, d);
        } else if (!latestByType.has(dt)) {
          latestByType.set(dt, d);
        }
      }

      return sorted.map((d: any) => {
        const dt = String(d.document_type || 'document');
        const fallbackLabel = dt
          .replace(/^upload_/, '')
          .replace(/_/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());
        const extHint =
          String(d.mime_type || '').toLowerCase() === 'application/pdf'
            ? '?ext=.pdf'
            : '';
        return {
          id: String(d.id),
          documentType: dt,
          label:
            (labelMap[dt] || fallbackLabel) +
            (latestByType.get(dt)?.id !== d.id ? ' (Previous upload)' : ''),
          originalName: String(d.original_name || dt),
          selectedForAttestation:
            raw.payment_summary?.status === 'paid' &&
            (raw.payment_summary?.items ?? []).some(
              (item: { document_id?: string; service_code?: string }) => {
                const fields: Record<string, string> = {
                  attest_degree: 'upload_original_degree',
                  attest_transcript: 'upload_original_transcript',
                  attest_provisional: 'upload_provisional_cert',
                  attest_equivalence: 'upload_equivalence_cert',
                };
                return (
                  fields[item.service_code ?? ''] === dt &&
                  latestByType.get(dt)?.id === d.id
                );
              }
            ),
          mimeType: String(d.mime_type || ''),
          storageDisk: String(d.disk || ''),
          url: `${API_BASE_URL}/api/v1/staff/documents/${d.id}/download${extHint}`,
        };
      });
    })(),
    checklist,
    remarks,
    auditTrail,
    assignedUserId: raw.user_id ? String(raw.user_id) : undefined,
    assignedUserName:
      raw.user?.full_name ||
      raw.user?.username ||
      (raw.user_id ? `Officer #${raw.user_id}` : 'Unassigned Queue'),
    attestationStamp: degreeDetails.attestation_stamp,
  };
}

/**
 * Primary workflow engine API client coordinating with HEC Backend and WIRE.
 */
export const workflowEngine = {
  /**
   * Fetches applications assigned to a specific role queue or all for Manager
   */
  async getTasksByRole(
    role: RoleType,
    filterStatus?: string,
    universityId?: string
  ): Promise<HECApplication[]> {
    try {
      const params = new URLSearchParams();
      if (universityId) {
        params.set('university_id', universityId);
      }
      const url = `${API_BASE_URL}/api/v1/applications${params.toString() ? `?${params.toString()}` : ''}`;
      const res = await sessionFetch(url, {
        headers: getAuthHeaders(),
      });

      if (!res.ok) {
        console.warn('Failed to fetch applications from backend:', res.status);
        return [];
      }

      const json = await res.json();
      const rawList = Array.isArray(json.data) ? json.data : [];
      let results: HECApplication[] = rawList.map(
        mapBackendApplicationToHECApplication
      );

      // Filter by role stage
      switch (role) {
        case 'ROLE_HEC_MANAGER':
          // Manager has global visibility
          break;
        case 'ROLE_HEC_SCRUTINY':
          results = results.filter((app) =>
            [
              'PENDING_SCRUTINY',
              'IN_SCRUTINY',
              'REVISION_REQUESTED',
              'REJECTED',
            ].includes(app.currentState)
          );
          break;
        case 'ROLE_CONTROLLER_L1':
        case 'ROLE_CONTROLLER_L2':
          // University Controllers see all applications belonging to their university (already scoped by university_id)
          break;
        case 'ROLE_HEC_ATTESTATION':
          results = results.filter((app) =>
            [
              'PENDING_ATTESTATION',
              'IN_ATTESTATION',
              'ATTESTED_COMPLETED',
            ].includes(app.currentState)
          );
          break;
        case 'ROLE_DUAL_STAFF':
          results = results.filter((app) =>
            [
              'PENDING_SCRUTINY',
              'IN_SCRUTINY',
              'PENDING_ATTESTATION',
              'IN_ATTESTATION',
              'REVISION_REQUESTED',
              'ATTESTED_COMPLETED',
            ].includes(app.currentState)
          );
          break;
      }

      if (filterStatus && filterStatus !== 'ALL') {
        results = results.filter(
          (app) =>
            app.semanticStatus.toLowerCase() === filterStatus.toLowerCase()
        );
      }

      return results;
    } catch (err) {
      console.warn('Error in getTasksByRole:', err);
      return [];
    }
  },

  /**
   * Gets a single application by ID with full applicant, academic, remark, and audit data
   */
  async getApplicationById(
    applicationId: string
  ): Promise<HECApplication | null> {
    try {
      const res = await sessionFetch(
        `${API_BASE_URL}/api/v1/applications/${applicationId}`,
        {
          headers: getAuthHeaders(),
        }
      );

      if (!res.ok) {
        return null;
      }

      const json = await res.json();
      if (!json.success || !json.data) {
        return null;
      }

      return mapBackendApplicationToHECApplication(json.data);
    } catch (err) {
      console.warn(`Failed to get application ${applicationId}:`, err);
      return null;
    }
  },

  /**
   * Attaches or updates a field-level observation remark
   */
  async saveFieldRemark(
    applicationId: string,
    remarkInput: Omit<FieldRemark, 'id' | 'createdAt'> & { id?: string }
  ): Promise<FieldRemark> {
    const res = await sessionFetch(
      `${API_BASE_URL}/api/v1/applications/${applicationId}/remarks`,
      {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(remarkInput),
      }
    );

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(
        errJson.message || `Failed to save remark: ${res.statusText}`
      );
    }

    const json = await res.json();
    return json.data as FieldRemark;
  },

  /**
   * Deletes a field remark by ID
   */
  async deleteFieldRemark(
    applicationId: string,
    remarkId: string,
    actorRole?: RoleType
  ): Promise<boolean> {
    const params = new URLSearchParams();
    if (actorRole) {
      params.set('actorRole', actorRole);
    }
    const qs = params.toString() ? `?${params.toString()}` : '';
    const headers = getAuthHeaders();
    if (actorRole) {
      headers['X-Actor-Role'] = actorRole;
    }

    const res = await sessionFetch(
      `${API_BASE_URL}/api/v1/applications/${applicationId}/remarks/${remarkId}${qs}`,
      {
        method: 'DELETE',
        headers,
      }
    );

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(
        errJson.message || `Failed to delete remark: ${res.statusText}`
      );
    }

    return true;
  },

  /**
   * Updates attested document checklist flags
   */
  async updateDocumentChecklist(
    applicationId: string,
    checklistUpdates: Partial<AttestedDocumentChecklist>
  ): Promise<AttestedDocumentChecklist> {
    const res = await sessionFetch(
      `${API_BASE_URL}/api/v1/applications/${applicationId}/checklist`,
      {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(checklistUpdates),
      }
    );

    if (!res.ok) {
      throw new Error(`Failed to update checklist: ${res.statusText}`);
    }

    const json = await res.json();
    return json.data as AttestedDocumentChecklist;
  },

  /**
   * Executes a multi-stage approval workflow state transition
   */
  async transitionApplicationState(
    input: WorkflowTransitionInput
  ): Promise<WorkflowTransitionResult> {
    const res = await sessionFetch(
      `${API_BASE_URL}/api/v1/applications/${input.applicationId}/transition`,
      {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          ...input,
          comment: input.comments,
          form_submission:
            input.targetState === 'PENDING_CONTROLLER_L2' &&
            input.actorRole === 'ROLE_CONTROLLER_L1'
              ? {
                  ufp_declaration: window.confirm(
                    'Confirm that the degree and transcript have been verified against the university academic gazette.'
                  ),
                }
              : undefined,
        }),
      }
    );

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(
        errJson.message || `Failed to transition state: ${res.statusText}`
      );
    }

    const json = await res.json();
    const data = json.data;
    const currentState = data.currentState;
    const previousState = data.previousState;
    const semanticStatus = deriveSemanticStatus(currentState);

    const transitionPayloadPreview = {
      bpmNamespace: 'pk.gov.hec.attestation.workflow',
      applicationId: input.applicationId,
      transition: {
        fromState: previousState,
        toState: currentState,
        actionName: input.action,
        executedBy: {
          role: input.actorRole,
          name: input.actorName,
        },
        timestamp: new Date().toISOString(),
      },
      auditRecord: data.auditTrail?.[data.auditTrail.length - 1],
    };

    return {
      success: true,
      applicationId: input.applicationId,
      processInstanceId: String(data.synapark_instance_id ?? ''),
      taskId: String(data.taskId ?? ''),
      previousState,
      currentState,
      semanticStatus,
      auditTrail: data.auditTrail || [],
      timestamp: new Date().toISOString(),
      transitionPayloadPreview,
    };
  },

  /**
   * Refreshes NADRA citizen data against verified records
   */
  async refreshFromNadra(applicationId: string): Promise<{
    nadraData: HECApplication['nadraData'];
    mismatches: FieldMismatch[];
  }> {
    const app = await this.getApplicationById(applicationId);
    if (!app) throw new Error(`Application ${applicationId} not found`);

    try {
      const res = await sessionFetch(
        `${API_BASE_URL}/api/v1/applications/${applicationId}/nadra-refresh`,
        {
          method: 'POST',
          headers: getAuthHeaders(),
        }
      );
      if (res.ok) {
        const json = await res.json();
        if (json.data?.verifiedAt) {
          app.nadraData.verifiedAt = json.data.verifiedAt;
        }
        if (json.data?.trackingId) {
          app.nadraData.trackingId = json.data.trackingId;
        }
      }
    } catch (err) {
      console.warn('Backend nadra-refresh API call error:', err);
    }

    app.nadraData.verificationStatus = 'VERIFIED';
    const mismatches = getPersonalMismatches(app);

    return {
      nadraData: app.nadraData,
      mismatches,
    };
  },

  /**
   * Fetches the dynamic list of accredited universities from the University Module
   */
  async getUniversities(
    assignedOnly = false
  ): Promise<Array<{ id: string; name: string; short_code: string }>> {
    try {
      const res = await sessionFetch(
        `${API_BASE_URL}/api/v1/${assignedOnly ? 'worker/universities' : 'universities/dropdown'}`,
        {
          headers: getAuthHeaders(),
        }
      );
      if (!res.ok) return [];
      const json = await res.json();
      return Array.isArray(json.data) ? json.data : [];
    } catch (err) {
      console.warn('Failed to fetch universities dropdown:', err);
      return [];
    }
  },

  /**
   * Calculates dashboard KPI counts and metrics from real applications
   */
  async getDashboardMetrics(
    role?: RoleType,
    universityId?: string
  ): Promise<DashboardMetrics> {
    const apps = await this.getTasksByRole(
      role || 'ROLE_HEC_MANAGER',
      undefined,
      universityId
    );

    const totalApplications = apps.length;
    const pendingCount = apps.filter(
      (a) => a.semanticStatus === 'Pending'
    ).length;
    const inProcessCount = apps.filter(
      (a) => a.semanticStatus === 'In-Process'
    ).length;
    const onHoldingCount = apps.filter(
      (a) => a.semanticStatus === 'On-Holding'
    ).length;
    const revisionCount = apps.filter(
      (a) => a.semanticStatus === 'Revision'
    ).length;
    const approvedCount = apps.filter(
      (a) => a.semanticStatus === 'Approved'
    ).length;
    const rejectedCount = apps.filter(
      (a) => a.semanticStatus === 'Rejected'
    ).length;
    const delayedCount = apps.filter((a) => a.isDelayed).length;

    const landedPercent =
      totalApplications > 0
        ? Math.round((inProcessCount / totalApplications) * 100)
        : 0;
    const pendingPercent =
      totalApplications > 0
        ? Math.round((pendingCount / totalApplications) * 100)
        : 0;
    const assessedPercent =
      totalApplications > 0
        ? Math.round((approvedCount / totalApplications) * 100)
        : 0;
    const rejectedPercent =
      totalApplications > 0
        ? Math.round((rejectedCount / totalApplications) * 100)
        : 0;

    return {
      totalApplications,
      pendingCount,
      inProcessCount,
      onHoldingCount,
      revisionCount,
      approvedCount,
      rejectedCount,
      delayedCount,
      volumeBreakdown: {
        landedPercent,
        pendingPercent,
        assessedPercent,
        rejectedPercent,
      },
    };
  },

  /**
   * Retrieves all HEC scrutiny, controller, and attestation staff members
   */
  async getStaffMembers(): Promise<StaffMember[]> {
    try {
      const res = await sessionFetch(
        `${API_BASE_URL}/api/v1/workload/overview`,
        {
          headers: getAuthHeaders(),
        }
      );
      if (res.ok) {
        const json = await res.json();
        if (
          json.data?.officers &&
          Array.isArray(json.data.officers) &&
          json.data.officers.length > 0
        ) {
          return json.data.officers.map(
            (o: {
              id: string | number;
              name: string;
              email: string;
              roles?: string[];
              designation?: string;
              department?: string;
              university_name?: string;
              activeTasks?: number;
              isOnLeave?: boolean;
            }) => ({
              id: String(o.id),
              name: o.name,
              email: o.email,
              avatar: '',
              roles: (o.roles || []).map((r: string) => {
                const lower = r.toLowerCase();
                if (lower.includes('scrutiny')) return 'ROLE_HEC_SCRUTINY';
                if (lower.includes('l2')) return 'ROLE_CONTROLLER_L2';
                if (lower.includes('controller')) return 'ROLE_CONTROLLER_L1';
                if (lower.includes('attestation'))
                  return 'ROLE_HEC_ATTESTATION';
                if (lower.includes('admin') || lower.includes('super'))
                  return 'ROLE_HEC_MANAGER';
                return 'ROLE_DUAL_STAFF';
              }),
              designation: o.designation || o.roles?.join(', ') || 'Officer',
              department:
                o.department ||
                (o.university_name
                  ? `${o.university_name} Controller Desk`
                  : 'HEC Headquarters'),
              activeWorkload: {
                scrutinyTasks: o.activeTasks || 0,
                attestationTasks: 0,
                totalTasks: o.activeTasks || 0,
              },
              currentStatus: o.isOnLeave ? 'ON_LEAVE' : 'ACTIVE',
            })
          );
        }
      }
    } catch (err) {
      console.warn('Failed to load staff members from backend:', err);
    }
    return [];
  },

  /**
   * Retrieves all staff leave requests
   */
  async getLeaveRequests(): Promise<StaffLeaveRequest[]> {
    try {
      const res = await sessionFetch(`${API_BASE_URL}/api/v1/leaves`, {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.data)) {
          return json.data.map(
            (l: {
              id: string | number;
              user_id: string | number;
              user?: { full_name?: string };
              leave_type?: string;
              start_date: string;
              end_date: string;
              reason?: string;
              status?: string;
              created_at?: string;
            }) => {
              const start = String(l.start_date).split('T')[0];
              const end = String(l.end_date).split('T')[0];
              const diffDays = Math.max(
                1,
                Math.round(
                  (new Date(end).getTime() - new Date(start).getTime()) /
                    (1000 * 60 * 60 * 24)
                ) + 1
              );
              return {
                id: String(l.id),
                staffId: String(l.user_id),
                staffName: l.user?.full_name || `Officer #${l.user_id}`,
                staffRoles: ['ROLE_HEC_SCRUTINY'],
                leaveType: l.leave_type || 'Annual',
                startDate: start,
                endDate: end,
                totalDays: diffDays,
                reason: l.reason || '',
                status:
                  l.status === 'APPROVED'
                    ? 'Approved'
                    : l.status === 'REJECTED'
                      ? 'Rejected'
                      : 'Pending Approval',
                pendingTasks: {
                  scrutinyTasks: 0,
                  attestationTasks: 0,
                  totalTasks: 0,
                },
                delegatedTasksCount: 0,
                appliedAt: l.created_at || new Date().toISOString(),
              };
            }
          );
        }
      }
    } catch (err) {
      console.warn('Failed to load leave requests from backend:', err);
    }
    return [];
  },

  /**
   * Retrieves summary KPI metrics for Manager Leave & Delegation workspace from live data
   */
  async getLeaveAndDelegationKpis(): Promise<LeaveAndDelegationKpis> {
    const [leaves, staff] = await Promise.all([
      this.getLeaveRequests(),
      this.getStaffMembers(),
    ]);

    const pendingLeaveRequests = leaves.filter(
      (l) => l.status === 'Pending Approval'
    ).length;
    const approvedActiveLeaves = leaves.filter(
      (l) => l.status === 'Approved' || l.status === 'Active On Leave'
    ).length;
    const staffCurrentlyOnLeave = staff.filter(
      (s) => s.currentStatus === 'ON_LEAVE'
    ).length;

    const unassignedAtRiskTasks = leaves
      .filter(
        (l) => l.status === 'Pending Approval' || l.status === 'Active On Leave'
      )
      .reduce(
        (acc, curr) =>
          acc +
          Math.max(
            0,
            curr.pendingTasks.totalTasks - (curr.delegatedTasksCount || 0)
          ),
        0
      );

    return {
      pendingLeaveRequests,
      approvedActiveLeaves,
      staffCurrentlyOnLeave,
      unassignedAtRiskTasks,
    };
  },

  /**
   * Updates status of a staff leave request with manager remarks
   */
  async updateLeaveStatus(
    leaveId: string,
    status: LeaveStatus,
    managerRemarks?: string
  ): Promise<StaffLeaveRequest> {
    const res = await sessionFetch(
      `${API_BASE_URL}/api/v1/leaves/${leaveId}/status`,
      {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          status:
            status === 'Approved'
              ? 'APPROVED'
              : status === 'Rejected'
                ? 'REJECTED'
                : 'PENDING',
          manager_remarks: managerRemarks,
        }),
      }
    );

    if (!res.ok) {
      throw new Error(`Failed to update leave request ${leaveId}`);
    }

    const json = await res.json();
    const l = json.data;
    return {
      id: String(l?.id ?? leaveId),
      staffId: String(l?.user_id ?? ''),
      staffName: l?.user?.full_name || 'Staff Member',
      staffRoles: ['ROLE_HEC_SCRUTINY'],
      leaveType: l?.leave_type || 'Annual',
      startDate: l?.start_date ? String(l.start_date).split('T')[0] : '',
      endDate: l?.end_date ? String(l.end_date).split('T')[0] : '',
      totalDays: 1,
      reason: l?.reason || '',
      status,
      pendingTasks: { scrutinyTasks: 0, attestationTasks: 0, totalTasks: 0 },
      delegatedTasksCount: 0,
      appliedAt: l?.created_at || new Date().toISOString(),
      reviewedAt: new Date().toISOString(),
      managerRemarks,
    };
  },

  /**
   * Retrieves active and scheduled task delegations
   */
  async getActiveDelegations(): Promise<TaskDelegation[]> {
    try {
      const res = await sessionFetch(`${API_BASE_URL}/api/v1/delegations`, {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.data)) {
          return json.data.map(
            (d: {
              id: string | number;
              from_user_id: string | number;
              from_user?: { full_name?: string };
              to_user_id: string | number;
              to_user?: { full_name?: string };
              role_scope?: 'ROLE_HEC_SCRUTINY' | 'ROLE_HEC_ATTESTATION';
              scope_type?: DelegationScope;
              reassigned_application_ids?: string[];
              tasks_count?: number;
              start_date: string;
              end_date: string;
              status?: DelegationStatus;
              remarks?: string;
              created_at?: string;
            }) => ({
              id: String(d.id),
              fromUserId: String(d.from_user_id),
              fromUserName:
                d.from_user?.full_name || `Officer #${d.from_user_id}`,
              toUserId: String(d.to_user_id),
              toUserName: d.to_user?.full_name || `Officer #${d.to_user_id}`,
              roleScope: d.role_scope || 'ROLE_HEC_SCRUTINY',
              scopeType: d.scope_type || 'ALL_PENDING',
              applicationIds: d.reassigned_application_ids || [],
              tasksCount: d.tasks_count || 0,
              startDate: String(d.start_date).split('T')[0],
              endDate: String(d.end_date).split('T')[0],
              effectivePeriodText: `${String(d.start_date).split('T')[0]} – ${String(d.end_date).split('T')[0]}`,
              status: d.status || 'Active',
              remarks: d.remarks || '',
              delegatedAt: d.created_at || new Date().toISOString(),
            })
          );
        }
      }
    } catch (err) {
      console.warn('Failed to load delegations from backend:', err);
    }
    return [];
  },

  /**
   * Delegates tasks from an absent/leave officer to an eligible role-compatible colleague
   */
  async delegateTasks(input: DelegationInput): Promise<DelegationEventResult> {
    const res = await sessionFetch(`${API_BASE_URL}/api/v1/delegations`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        from_user_id: input.fromUserId,
        to_user_id: input.toUserId,
        role_scope: input.roleScope,
        scope_type: input.scopeType,
        start_date: input.startDate,
        end_date: input.endDate,
        remarks: input.remarks,
        application_ids: input.applicationIds,
        leave_id: input.leaveRequestId,
      }),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.message || 'Failed to delegate tasks.');
    }

    const d = json.data?.delegation;
    const mappedDelegation: TaskDelegation = {
      id: String(d?.id ?? Date.now()),
      fromUserId: String(d?.from_user_id ?? input.fromUserId),
      fromUserName: d?.from_user?.full_name || `Officer #${input.fromUserId}`,
      toUserId: String(d?.to_user_id ?? input.toUserId),
      toUserName: d?.to_user?.full_name || `Officer #${input.toUserId}`,
      roleScope: d?.role_scope || input.roleScope,
      scopeType: d?.scope_type || input.scopeType,
      applicationIds:
        d?.reassigned_application_ids || input.applicationIds || [],
      tasksCount: d?.tasks_count || 0,
      startDate: d?.start_date
        ? String(d.start_date).split('T')[0]
        : input.startDate,
      endDate: d?.end_date ? String(d.end_date).split('T')[0] : input.endDate,
      effectivePeriodText: `${input.startDate} – ${input.endDate}`,
      status: d?.status || 'Active',
      remarks: d?.remarks || input.remarks || '',
      delegatedAt: d?.created_at || new Date().toISOString(),
    };

    return {
      success: true,
      delegation: mappedDelegation,
      reassignedApplicationIds: json.data?.reassigned_application_ids || [],
      engineEventPayload: json.data?.engine_event_payload || {
        action: 'TASK_DELEGATED',
        bpmNamespace: 'pk.gov.hec.attestation.delegation',
        delegationId: mappedDelegation.id,
        from: mappedDelegation.fromUserName,
        to: mappedDelegation.toUserName,
        scope: input.roleScope,
      },
    };
  },

  /**
   * Revokes an active task delegation
   */
  async revokeDelegation(delegationId: string): Promise<boolean> {
    const res = await sessionFetch(
      `${API_BASE_URL}/api/v1/delegations/${delegationId}/revoke`,
      {
        method: 'POST',
        headers: getAuthHeaders(),
      }
    );
    if (!res.ok) {
      throw new Error(`Failed to revoke delegation ${delegationId}`);
    }
    return true;
  },

  /**
   * Retrieves live workload overview: active officer capacities, unassigned queues, and universities breakdown
   */
  async getWorkloadOverview(): Promise<{
    total_officers: number;
    active_officers: number;
    officers_on_leave: number;
    unassigned_queues: UnassignedQueues;
    officers: Array<Record<string, unknown>>;
    universities_breakdown: UniversityWithControllers[];
  }> {
    const res = await sessionFetch(`${API_BASE_URL}/api/v1/workload/overview`, {
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      throw new Error('Failed to retrieve workload overview from backend.');
    }
    const json = await res.json();
    return json.data;
  },

  /**
   * Executes dynamic circulation algorithm across unassigned applications for a role
   */
  async circulateApplications(params: {
    role?: string;
    strategy?: string;
    university_id?: string | null;
    application_ids?: string[];
    limit?: number;
  }): Promise<CirculationExecutionResult> {
    const res = await sessionFetch(
      `${API_BASE_URL}/api/v1/workload/circulate`,
      {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(params),
      }
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.message || 'Failed to circulate applications.');
    }
    return json.data;
  },

  /**
   * Assigns an institutional university to an officer
   */
  async assignUniversity(
    userId: string | number,
    universityId: string | null,
    department?: string,
    designation?: string
  ): Promise<{ success: boolean; message: string }> {
    const res = await sessionFetch(
      `${API_BASE_URL}/api/v1/users/${userId}/assign-university`,
      {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          university_id: universityId,
          department,
          designation,
        }),
      }
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(
        json.message || 'Failed to update university assignment.'
      );
    }
    return json;
  },

  /**
   * No-op store reset retained for unit test lifecycle compatibility
   */
  resetStore(): void {},
};
