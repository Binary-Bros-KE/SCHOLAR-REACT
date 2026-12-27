import type { AppearanceRecord } from "./theme";
export type Choice = {
  schoolId: string;
  institution: string;
  workspace: "admin" | "tutor" | "student";
  role: string;
  legacy: boolean;
  institutionOwner?: boolean;
};
export type Session = {
  tenant?: {
    id: string;
    name: string;
    slug: string;
    appearance?: AppearanceRecord;
  };
  platformOperator?: boolean;
  authenticated: boolean;
  user?: { id: string; name: string; email: string };
  csrfToken?: string;
  choices?: Choice[];
};
export type Workspace = {
  appearance: AppearanceRecord;
  context: Choice & { actions: string[]; tabs?: string[] | null; roleName?: string | null };
  summary: {
    students: number;
    activeStudents: number;
    classes: number;
    attendanceToday: number;
  };
  students: {
    id: string;
    admissionNumber: string;
    firstName: string;
    lastName: string;
    active: boolean;
    birthDate?: string | null;
  }[];
  studentsTruncated: boolean;
  classes: {
    id: string;
    name: string;
    capacity: number | null;
    active: boolean;
  }[];
  asOf: string;
  schoolDay: string;
};
// The API is its own server. Locally it is http://localhost:3000; a deployed build sets
// VITE_API_URL (for example https://api.tanzhotelms.com) when it is built.
const configuredApi = import.meta.env.VITE_API_URL || "http://localhost:3000";
// Locally the sign-in cookie only travels when the page and the API share a host name,
// so a page opened on school.localhost or 127.0.0.1 calls the API on that same host.
function apiBase(configured: string) {
  const url = new URL(configured),
    page = window.location.hostname,
    local = (host: string) =>
      host === "localhost" || host === "127.0.0.1" || host.endsWith(".localhost");
  if (local(url.hostname) && local(page)) url.hostname = page;
  return url.href.replace(/\/+$/, "");
}
export const API_URL = apiBase(configuredApi);
export const apiUrl = (path: string) => API_URL + path;
// Shipped default for schools that haven't uploaded their own sign-in photo.
export const DEFAULT_SIGN_IN_PHOTO = "/sign-in/default.jpg";
export const brandImageUrl = (school: string, kind: "logo" | "favicon", version: number) =>
  apiUrl("/web/public/brand-image?" + new URLSearchParams({ school, kind, v: String(version) }));
export const courseImageUrl = (school: string, course: string, version: number) =>
  apiUrl("/web/public/course-image?" + new URLSearchParams({ school, course, v: String(version) }));
export const signInPhotoUrl = (photo: { school: string; version: number } | null) =>
  photo
    ? apiUrl("/web/public/sign-in-image?" + new URLSearchParams({ school: photo.school, v: String(photo.version) }))
    : DEFAULT_SIGN_IN_PHOTO;
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}
export async function request<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    csrf?: string;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const response = await fetch(apiUrl(path), {
    method: options.method ?? "GET",
    credentials: "include",
    cache: "no-store",
    signal: options.signal ?? AbortSignal.timeout(15000),
    headers: {
      Accept: "application/json",
      ...(options.body !== undefined
        ? { "Content-Type": "application/json" }
        : {}),
      ...(options.csrf ? { "X-Scholar-CSRF": options.csrf } : {}),
    },
    ...(options.body !== undefined
      ? { body: JSON.stringify(options.body) }
      : {}),
  });
  if (response.status === 204) return undefined as T;
  const result = await response.json();
  if (!response.ok)
    throw new ApiError(response.status, result.error ?? "REQUEST_FAILED");
  return result;
}
export const errorMessage = (error: unknown) =>
  error instanceof ApiError
    ? ({
        INVALID_APPEARANCE:
          "Choose six-digit hex colors and an available font.",
        INVALID_SIGN_IN_IMAGE: "Choose a JPEG, PNG or WebP photo.",
        SIGN_IN_IMAGE_TOO_LARGE: "This photo is too large even after resizing. Choose a smaller photo.",
        INVALID_COURSE_IMAGE: "Choose a JPEG, PNG or WebP photo for the cover.",
        STUDENT_LOGIN_NOT_FOUND: "This student has no sign-in yet.",
        STUDENT_LOGIN_IS_STAFF: "This login also works as staff. Change its password from Employees.",
        COURSE_IMAGE_TOO_LARGE: "This cover photo is too large even after resizing. Choose a smaller photo.",
        STALE_APPEARANCE:
          "The school theme changed. Reload the saved theme and try again.",
        INVALID_CREDENTIALS: "The email or password is incorrect.",
        SCHOOL_ADDRESS_REQUIRED:
          "This email signs in to more than one school. Open your school's own address to sign in.",
        RECOVERY_UNAVAILABLE:
          "This recovery code expired or was already used. Request a new code.",
        SHARED_IDENTITY_RECOVERY_REQUIRES_OPERATOR:
          "This identity belongs to more than one institution. Password recovery requires the account owner or platform operator; this institution cannot reset it.",
        STALE_EMPLOYEE:
          "This employee changed while the form was open. Close the form, refresh the employee and review the latest version.",
        CONFLICT:
          "A record with these details already exists. Refresh and check the employee number or department name.",
        INVALID_DEPARTMENT: "Select an active department in this institution.",
        CANNOT_CHANGE_SELF:
          "You cannot change your own access through employee administration.",
        OWNER_PROTECTED:
          "The institution owner is protected from these employee access changes.",
        LAST_SUPER_ADMIN: "The last Super Admin cannot be removed.",
        INVALID_SCOPE:
          "Choose records belonging to this institution and the selected role.",
        MEMBERSHIP_EXISTS:
          "An account with this email already exists. Choose \"Link an existing institution account\" instead.",
        PASSWORD_TOO_SHORT: "Enter your password (at least 5 characters).",
        PASSWORD_REQUIRES_12_CHARACTERS:
          "Enter your account password (at least 12 characters).",
        RATE_LIMITED: "Too many sign-in attempts. Please wait a minute.",
        STALE_TRANSCRIPT_RECORD:
          "Published results or enrollment changed. Refresh the academic record before issuing.",
        TRANSCRIPT_RESULTS_INCOMPLETE:
          "All registered courses need published results before issuing a transcript.",
        TRANSCRIPT_ALREADY_ISSUED:
          "A current transcript already exists for these results. Open it from issued transcripts.",
        TRANSCRIPT_REVOKED: "This transcript has already been revoked.",
        ACADEMIC_RECORD_CONTEXT_LIMIT:
          "This academic record exceeds the supported context limit. Contact your administrator.",
        SEMESTER_CLOSE_BLOCKED:
          "Close outstanding offerings and intakes and obtain current Registrar decisions before closing the semester.",
        STALE_PROGRESSION_REVIEW:
          "The evidence or decision changed. Refresh and review the current results before confirming.",
        PROGRESSION_RESULTS_INCOMPLETE:
          "Progress requires an active student and program with published results for every registered course.",
        PROGRESSION_NO_ENROLLMENT:
          "This program has no course enrollment in the selected semester.",
        PROGRESSION_CONTEXT_LIMIT:
          "This review exceeds the supported context limit. Narrow your review or contact an administrator.",
        PLATFORM_FORBIDDEN: "Platform access is unavailable for this account.",
        SUBSCRIPTION_REQUIRED:
          "Your institution needs an active subscription. Contact your institution administrator.",
        TENANT_LICENCE_INVALID:
          "Your institution's access is unavailable. Contact School Desk support.",
        LICENCE_UNAVAILABLE:
          "This licence key is invalid, expired, revoked or already used for this institution.",
        LICENCE_STALE_COVERAGE:
          "The subscription changed after this invoice was issued. Contact the platform operator for updated coverage.",
        INVOICE_UNPAID:
          "The subscription invoice is not fully settled. Contact the platform operator.",
        TENANT_SUSPENDED:
          "This institution is suspended. Contact the platform operator.",
        DATABASE_NOT_CONFIGURED:
          "The school server is not connected to its database. Ask your administrator to finish setup.",
        UNAUTHORIZED: "Your session has ended. Please sign in again.",
        WORKSPACE_FORBIDDEN: "You no longer have access to this workspace.",
        SCHOOL_SESSION_REVOKED: "Your access to this institution was revoked.",
        FORBIDDEN: "You do not have permission to view this workspace.",
        ORIGIN_FORBIDDEN:
          "The website address does not match the server configuration.",
        CSRF_REQUIRED: "Your session needs refreshing. Reload and try again.",
      }[error.code] ??
      (
        {
          STALE_ACADEMIC_RECORD:
            "Someone changed this academic record. Close the editor and reopen the current record before saving changes.",
          STALE_TEACHING_RECORD:
            "Teaching, registration or assessment data changed. Cancel the form, refresh learning and review the latest records.",
          TEACHING_ADMIN_REQUIRED:
            "An Academic Administrator or Super Admin must make this decision.",
          TEACHING_TUTOR_UNAVAILABLE:
            "Choose an active institution account with a Tutor assignment.",
          TEACHING_OFFERING_CLOSED:
            "This action requires an open offering and academic period.",
          TEACHING_INVALID_PLAN:
            "Review assessment names, dates, maximum points and unique identifiers.",
          TEACHING_INVALID_WEIGHTS: "Assessment weights cannot exceed 100%.",
          TEACHING_WEIGHTS_INCOMPLETE:
            "Assessment weights must total exactly 100% before publication.",
          TEACHING_MARKS_INCOMPLETE:
            "Every assessment needs a valid score or an explicit absence for every current student.",
          TEACHING_PLAN_LOCKED:
            "Assessment definitions are protected after marking begins. Review the existing plan.",
          TEACHING_PLAN_REQUIRED:
            "Configure the assessment plan before publishing results.",
          TEACHING_RESULTS_PUBLISHED:
            "Results are already published. An administrator must withdraw the publication before corrections or new enrollment.",
          TEACHING_PUBLICATION_WITHDRAWN:
            "This publication has already been withdrawn.",
          TEACHING_ASSESSMENT_UNAVAILABLE:
            "Choose an existing assessment whose date has arrived.",
          TEACHING_INVALID_SCORE:
            "Enter a score within the assessment maximum, or record an explicit absence.",
          TEACHING_INVALID_ATTENDANCE_DATE:
            "Choose a teaching date when the student was enrolled, today or earlier.",
          TEACHING_INVALID_DATE:
            "Assessment dates must fall within the academic period.",
          TEACHING_STUDENT_INACTIVE:
            "Draft marking requires an active student, program and course registration.",
          TEACHING_ROSTER_EMPTY:
            "There are no current active students to publish results for.",
          TEACHING_USE_EXISTING_MARK:
            "This record already exists. Refresh before correcting it.",
          TEACHING_INVALID_MEETING:
            "Choose a weekday and a valid start and end time on the same day.",
          TEACHING_TIMETABLE_CONFLICT:
            "This offering already has an overlapping meeting.",
          TEACHING_ROOM_CONFLICT:
            "This room is already scheduled at that time.",
          TEACHING_TUTOR_CONFLICT:
            "An assigned tutor already teaches at that time.",
          TEACHING_STUDENT_CONFLICT:
            "A registered student has another class at that time.",
          TEACHING_HISTORY_PROTECTED:
            "This offering has teaching history. Its academic references are protected.",
          TEACHING_CATALOG_CHANGED:
            "Teaching data changed while loading. Refresh for a consistent view.",
          TEACHING_CONTEXT_LIMIT:
            "This view exceeds the current teaching detail limit. Ask an administrator to review it.",
          TEACHING_HISTORY_LIMIT:
            "This record reached its correction-history limit.",
          STUDENT_ACCOUNT_EXISTS:
            "This student or account already has a student link. Review the current access before replacing it.",
          STALE_FINANCE_RECORD:
            "A financial record changed. Cancel the form, refresh finance and review current amounts before trying again.",
          FINANCE_CATALOG_CHANGED:
            "Finance changed while loading. Refresh to load a consistent view.",
          FINANCE_APPROVAL_REQUIRED:
            "A Super Admin must approve this fee structure change or reversal.",
          FINANCE_INVALID_AMOUNT:
            "Enter a positive KES amount with at most two decimal places, within the supported transaction limit.",
          FINANCE_INVALID_ITEMS:
            "Use one to thirty charges, with unique codes, descriptions and positive exact amounts.",
          FINANCE_INVALID_DATE:
            "Enter a valid date. Payment dates cannot be in the future and new invoice due dates cannot be in the past.",
          FINANCE_INVALID_METHOD: "Choose cash, bank or mobile money.",
          FINANCE_INVALID_REFERENCE:
            "Use letters, numbers, dots, hyphens, slashes or underscores for the payment reference.",
          FINANCE_REFERENCE_UNAVAILABLE:
            "Choose academic records belonging to this institution.",
          FINANCE_FEE_LOCKED:
            "Activated fee structures are protected. Archive this structure without changing its charges, or create a new structure.",
          FINANCE_REGISTRATION_UNAVAILABLE:
            "Billing requires an active student identity and a pending or active program registration.",
          FINANCE_FEE_UNAVAILABLE:
            "Choose an active fee structure matching the program in an available academic period.",
          FINANCE_DUPLICATE_BILL:
            "A current invoice already exists for this fee structure, registration and period.",
          FINANCE_DUPLICATE_PAYMENT:
            "This payment reference has already been recorded for this method, including reversed receipts. Review the original record.",
          FINANCE_ALLOCATION_UNAVAILABLE:
            "Allocate a posted payment to an issued invoice for the same student.",
          FINANCE_ALLOCATION_EXCEEDS_BALANCE:
            "The amount exceeds the available receipt credit or outstanding invoice balance.",
          FINANCE_ALREADY_REVERSED:
            "This record has already been reversed or voided. Refresh to review its history.",
          FINANCE_UNALLOCATE_FIRST:
            "A Super Admin must void active allocations before reversing this document.",
          FINANCE_CONTEXT_LIMIT:
            "This account exceeds the current detail limit. Ask your administrator to review its history.",
          SETUP_CONTEXT_LIMIT:
            "This institution exceeds the current setup review limit. Use the individual modules to review records and contact support.",
          JOURNEY_CONTEXT_LIMIT:
            "This student exceeds the journey history limit. Review the student in the individual modules and contact support.",
          FINANCE_JOURNAL_UNAVAILABLE:
            "The original journal is unavailable. Ask your administrator to investigate before proceeding.",
          FINANCE_RECORD_EXISTS:
            "This financial record identifier already exists. Refresh and review the record.",
          STALE_REGISTRATION_RECORD:
            "Someone changed this profile or registration. Cancel the form, refresh records and review the latest version.",
          REGISTRATION_DIRECTORY_CHANGED:
            "The student directory changed while loading. Refresh to load a consistent version.",
          REGISTRATION_INVALID_PROFILE:
            "Check the contact fields and email addresses. Up to ten contacts and ten sponsors are allowed.",
          REGISTRATION_INVALID_STATE:
            "This decision is unavailable in the current registration state. Refresh and review the record.",
          REGISTRATION_ACTIVE_PROGRAM_REQUIRED:
            "Activate the program and ensure the student identity is active before enrolling in courses.",
          REGISTRATION_STUDENT_INACTIVE:
            "This student identity is inactive. Review their status before activating registration.",
          REGISTRATION_OTHER_ACTIVE_PROGRAM:
            "Another program is pending or active. Review the student program history first.",
          REGISTRATION_REFERENCE_UNAVAILABLE:
            "A referenced program, curriculum, campus or intake is unavailable. Review academic configuration.",
          REGISTRATION_COHORT_UNAVAILABLE:
            "Choose an active cohort belonging to the selected intake.",
          REGISTRATION_COHORT_FULL: "The selected cohort is full.",
          REGISTRATION_OFFERING_UNAVAILABLE:
            "The offering must be open and match this student curriculum and campus, in an open period.",
          REGISTRATION_WINDOW_CLOSED:
            "The registration window for this period is closed.",
          REGISTRATION_PREREQUISITES_REQUIRED:
            "Verify evidence of prerequisite completion before enrolling in this unit.",
          REGISTRATION_DUPLICATE_UNIT:
            "This student is already registered for this unit in this period.",
          REGISTRATION_OFFERING_FULL:
            "The last available seat was taken. Choose another offering or review capacity.",
          REGISTRATION_USE_EXISTING_COURSE:
            "This course has registration history. Refresh and select the existing offering to enroll again.",
          REGISTRATION_CREDIT_EXISTS:
            "This unit already has valid prior-learning verification.",
          REGISTRATION_CREDIT_IN_USE:
            "Withdraw dependent course registrations before voiding this prerequisite verification.",
          REGISTRATION_UNIT_ENROLLED:
            "This unit currently has an active course registration. Review it before verifying prior learning.",
          REGISTRATION_UNIT_ALREADY_VERIFIED:
            "This unit already has verified prior completion. Repeated attempts require a separate policy.",
          REGISTRATION_UNIT_NOT_IN_CURRICULUM:
            "Choose a unit from the pinned program curriculum.",
          REGISTRATION_INVALID_DATE:
            "Enter a valid completion date that is not in the future.",
          REGISTRATION_DIFFERENT_INTAKE_REQUIRED:
            "Choose a different intake for transfer.",
          REGISTRATION_INTAKE_HISTORY_EXISTS:
            "This student already has history in the target intake. Review the existing registration.",
          REGISTRATION_HISTORY_PROTECTED:
            "This academic record has registration history. Its identity and references are protected.",
          REGISTRATION_CAPACITY_BELOW_ENROLLMENT:
            "Withdraw affected registrations before reducing capacity or cancelling an offering.",
          REGISTRATION_CONTEXT_LIMIT:
            "This record exceeds the current detail limit. Ask your administrator to review it.",
          REGISTRATION_HISTORY_LIMIT:
            "This record has reached its decision-history limit. Ask your administrator to review it.",
          REGISTRATION_RECORD_EXISTS:
            "This registration identifier is already in use. Refresh and review the record.",
          STALE_ADMISSION_RECORD:
            "Someone changed this application or checklist. Refresh and review their changes before saving.",
          ACADEMIC_CATALOG_CHANGED:
            "The academic catalog changed while loading. Refresh to load a consistent version.",
          ADMISSION_CATALOG_CHANGED:
            "Applications changed while loading. Refresh to load the current directory.",
          ACADEMIC_INVALID_FIELDS: "Complete all fields in this academic form.",
          ACADEMIC_INVALID_TEXT: "Check required names and descriptions.",
          ACADEMIC_INVALID_CODE:
            "Use letters, numbers, dots, slashes, hyphens or underscores in codes.",
          ACADEMIC_INVALID_DATE_RANGE:
            "Check that each end date follows its start date.",
          ACADEMIC_INVALID_DATE: "Enter valid calendar dates.",
          ACADEMIC_INVALID_REFERENCE:
            "Choose valid records from this institution.",
          ACADEMIC_INVALID_NUMBER: "Check the numeric values in this form.",
          ACADEMIC_INVALID_CURRICULUM:
            "Review the curriculum units, semesters and prerequisites.",
          ADMISSION_INTAKE_NOT_OPEN: "This intake is not open for admissions.",
          ADMISSION_INTAKE_UNAVAILABLE:
            "The intake program, curriculum or campus is unavailable. Review academic configuration.",
          ADMISSION_REQUIREMENTS_INCOMPLETE:
            "Verify required documents and satisfy offer conditions before confirming admission.",
          ADMISSION_DUPLICATE_REVIEW_CHANGED:
            "Potential matches changed. Close this form and reopen admission confirmation to review the latest matches.",
          ADMISSION_OFFER_NOT_SATISFIED:
            "The offer expired or its conditions remain outstanding.",
          ADMISSION_OFFER_NOT_EXPIRED:
            "This offer has not reached its expiry date.",
          ADMISSION_INVALID_EXPIRY:
            "Set a valid offer expiry date, today or later.",
          ADMISSION_INVALID_TRANSITION:
            "This decision is unavailable in the current application state.",
          ADMISSION_INVALID_DOCUMENT:
            "Choose a document from this application checklist.",
          ADMISSION_OFFER_CONDITIONS_LOCKED:
            "Offer wording is locked. Update verification without changing the conditions.",
          ADMISSION_CHECKLIST_NOT_CONFIGURED:
            "Ask a Super Admin to configure this intake document checklist before creating applications.",
          ADMISSION_NOT_EDITABLE:
            "Applicant details cannot be edited in the current state.",
          ADMISSION_USE_DEFERRAL:
            "Use deferral to move this application to a different intake.",
          ADMISSION_DIFFERENT_INTAKE_REQUIRED:
            "Choose a different intake for deferral.",
          ADMISSION_INVALID_CONDITIONS:
            "Review condition text and verification evidence.",
          ADMISSION_ALREADY_CONVERTED:
            "This application is already admitted. Refresh to see the student record.",
          ADMISSION_ALREADY_REGISTERED:
            "This student is already registered in this intake.",
          ADMISSION_EXISTING_PROGRAM_REQUIRES_REVIEW:
            "This student already has program history requiring a registration review.",
          ADMISSION_COHORT_FULL:
            "This cohort has reached its capacity. Review the cohort placement.",
          ADMISSION_STUDENT_INACTIVE:
            "The selected student is inactive. Review their status before linking an admission.",
          COMPLETION_NOT_READY:
            "Completion requirements or review flags remain outstanding. Record a Hold or review the curriculum and evidence.",
          STALE_COMPLETION_REVIEW:
            "The policy assignment, evidence or decision changed. Refresh and reopen this review.",
          COMPLETION_CURRICULUM_NOT_PUBLISHED:
            "Publish the curriculum before assigning its grading policy.",
          COMPLETION_POLICY_ALREADY_ASSIGNED:
            "This policy is already assigned to the curriculum.",
          COMPLETION_CONTEXT_LIMIT:
            "This completion review exceeds the supported history size. Contact your administrator.",
          COMPLETION_CONTEXT_UNAVAILABLE:
            "The curriculum is unavailable. Review academic configuration.",
          INVALID_GRADING_POLICY:
            "Review the policy: unique grade labels and thresholds, a zero starting band, increasing points, and both passing and failing bands are required.",
          STALE_GRADING_POLICY:
            "This policy changed. Refresh policies and reopen it before continuing.",
          GRADING_POLICY_FROZEN:
            "Published policies are permanent. Copy this policy to create a new draft.",
          GRADING_POLICY_LIMIT:
            "The institution policy limit has been reached. Contact your administrator.",
          TENANT_NOT_FOUND:
            "No tenant exists at this address. Check the institution URL.",
          TENANT_CONTEXT_MISMATCH:
            "This account or workspace does not belong to this tenant address.",
          NOT_FOUND: "This record is unavailable in your institution.",
          OPERATION_REUSED:
            "This request identifier has already been used for a different change. Refresh before continuing.",
          COURSE_INVALID:
            "Check the course name, fee, duration, description and card color.",
          COURSE_EXAMS_REQUIRED: "Add between one and twenty exams.",
          COURSE_INVALID_EXAM: "Give every exam a name of up to 100 characters.",
          COURSE_INVALID_WEIGHT:
            "Give each exam a weight between 0.01% and 100%, with at most two decimal places.",
          COURSE_DUPLICATE_EXAM: "Each exam in a course needs a different name.",
          COURSE_NAME_TAKEN: "An active course already uses this name.",
          COURSE_EXISTS: "This course already exists. Refresh the course list.",
          COURSE_EXAM_HAS_RESULTS:
            "An exam you removed already has student scores. Keep it in the scheme, or clear those scores first.",
          STALE_COURSE:
            "This course or student record changed. Refresh and review it before saving.",
          COURSE_ARCHIVED:
            "This course is archived. Restore it before making changes.",
          COURSE_STUDENT_UNAVAILABLE:
            "Choose an active student from this institution.",
          COURSE_ALREADY_ENROLLED: "This student is already enrolled in this course.",
          COURSE_ENROLLMENT_INACTIVE:
            "This student has been withdrawn from the course.",
          COURSE_EXAM_NOT_IN_SCHEME:
            "Scores can only be recorded for this course's exams. Refresh the course.",
          STUDENT_ADMISSION_ABBREVIATION_REQUIRED:
            "Set your institution's abbreviation in System → Institution before admitting students.",
          STALE_INSTITUTION_PROFILE:
            "Someone else changed the institution details. Reload the page and review them before saving.",
          INSTITUTION_INVALID_NAME: "Enter the institution name (up to 200 characters).",
          INSTITUTION_INVALID_SHORT_NAME: "The short name can be up to 60 characters.",
          INSTITUTION_INVALID_ABBREVIATION:
            "Use 2–6 letters or numbers for the abbreviation, starting with a letter (e.g. ARB).",
          INSTITUTION_INVALID_LOCATION: "Check the address, city and country.",
          INSTITUTION_INVALID_OWNER_NAME: "The owner name can be up to 100 characters.",
          INSTITUTION_INVALID_OWNER_PHONE: "Enter a valid owner phone number, for example +254712345678.",
          INSTITUTION_INVALID_OWNER_EMAIL: "Enter a valid owner email address.",
          INSTITUTION_INVALID_LOGO: "Upload the logo as a PNG, JPEG or WebP image.",
          INSTITUTION_INVALID_FAVICON: "Upload the favicon as a PNG, JPEG or WebP image.",
          STUDENT_ADMISSION_COURSE_UNAVAILABLE:
            "Choose an active course. Refresh if a course was recently archived.",
          STUDENT_ADMISSION_NUMBER_TAKEN:
            "Another student already has this admission number.",
          STUDENT_ADMISSION_FEE_EXCEEDS_COURSE:
            "The upfront fee cannot be more than the course fee.",
          STUDENT_ADMISSION_INVALID_ADMISSION_NUMBER:
            "Use letters, numbers, slashes, dots, hyphens or underscores for the admission number.",
          STUDENT_ADMISSION_INVALID_ADMISSION_DATE:
            "The admission date must be a valid date, today or earlier.",
          STUDENT_ADMISSION_INVALID_COHORT_DATE: "Enter a valid cohort start date.",
          STUDENT_ADMISSION_INVALID_BIRTH_DATE:
            "Enter a valid date of birth in the past.",
          STUDENT_ADMISSION_INVALID_NAME: "Enter the student's first and last name.",
          STUDENT_ADMISSION_INVALID_GENDER: "Select the student's gender.",
          STUDENT_ADMISSION_INVALID_RELIGION: "Select a religion from the list.",
          STUDENT_ADMISSION_INVALID_NATIONALITY:
            "Nationality can be up to 60 characters.",
          STUDENT_ADMISSION_INVALID_EMAIL: "Enter a valid email address.",
          STUDENT_ADMISSION_INVALID_PHONE:
            "Enter a valid phone number, for example +254712345678.",
          STUDENT_ADMISSION_INVALID_NATIONAL_ID:
            "Enter a valid National ID or passport number (4–30 letters or numbers).",
          STUDENT_ADMISSION_INVALID_FEE:
            "Enter the upfront fee in KSH with at most two decimal places.",
          STUDENT_ADMISSION_INVALID_PAYMENT_METHOD: "Choose how the fee was paid.",
          STUDENT_ADMISSION_INVALID_TRANSACTION_CODE:
            "Use letters, numbers or hyphens for the payment reference.",
          PAYMENT_METHOD_UNAVAILABLE:
            "That payment method is no longer available. Reload and choose another, or turn it back on in Payment methods.",
          PAYMENT_REFERENCE_REQUIRED: "Enter the payment reference for this payment method.",
          PAYMENT_METHOD_NAME_TAKEN: "A payment method with this name already exists.",
          PAYMENT_METHOD_NOT_FOUND: "This payment method was deleted. Reload the page.",
          STALE_PAYMENT_METHOD: "Someone else changed this payment method. Reload the page and try again.",
          PAYMENT_METHOD_INVALID_NAME: "Enter a name for the payment method (up to 60 characters).",
          PAYMENT_METHOD_INVALID_CODE: "Keep the code and its label short (up to 60 and 40 characters).",
          PAYMENT_METHOD_INVALID_SECONDARY_CODE: "Keep the secondary code and its label short (up to 60 and 40 characters).",
          STUDENT_ADMISSION_INVALID_EMERGENCY_CONTACT:
            "Complete the emergency contact's name, relation and a valid phone number.",
          APPLICATION_NOT_FOUND: "This application no longer exists. Refresh the list.",
          STALE_APPLICATION:
            "Someone else updated this application. Close it and open it again to see the latest.",
          APPLICATION_INVALID_TRANSITION:
            "This application has moved on. Close it and open it again to see its current status.",
          APPLICATION_REASON_REQUIRED: "Give a reason for the rejection (3–1000 characters).",
          APPLICATION_DEPOSIT_TOO_LOW:
            "The deposit paid is less than the required admission deposit.",
          APPLICATION_NO_FAILED_EMAIL: "There is no failed email to send again.",
          STALE_ADMISSION_SETTINGS:
            "Someone else changed these settings. Reload the page and review them before saving.",
          ADMISSION_SETTINGS_INVALID_DEPOSIT:
            "Enter a deposit percentage from 0 to 100, or a fixed amount in KSH.",
          ADMISSION_SETTINGS_INVALID_PAYMENT_INSTRUCTIONS:
            "Payment instructions can be up to 1000 characters.",
          ADMISSION_SETTINGS_INVALID_MAIL_HOST: "Enter a valid SMTP server name, for example smtp.gmail.com.",
          ADMISSION_SETTINGS_INVALID_MAIL_PORT: "Enter a port number from 1 to 65535 (usually 465 or 587).",
          ADMISSION_SETTINGS_INVALID_MAIL_SECURITY: "Choose the connection security.",
          ADMISSION_SETTINGS_INVALID_MAIL_USERNAME: "The username can be up to 254 characters.",
          ADMISSION_SETTINGS_INVALID_MAIL_PASSWORD: "The app password can be up to 500 characters.",
          ADMISSION_SETTINGS_INVALID_MAIL_FROM:
            "Enter a valid sender email address (required when an SMTP server is set).",
          MAIL_NOT_CONFIGURED: "Set up the SMTP server and sender email, then save, before sending.",
          MAIL_HOST_NOT_ALLOWED: "This mail server address is not allowed. Use your provider's public SMTP server.",
          MAIL_PORT_NOT_ALLOWED: "Use a standard mail port: 465, 587, 25 or 2525.",
          MAIL_HOST_UNREACHABLE: "The SMTP server name could not be found. Check the spelling.",
          INVALID_EMAIL: "Enter a valid email address.",
          STAFF_INVALID_NAME: "Enter the employee's first and last name.",
          STAFF_INVALID_NUMBER: "The employee number can be up to 50 characters.",
          STAFF_INVALID_EMAIL: "Enter a valid email address.",
          STAFF_INVALID_PHONE: "The phone number can be up to 50 characters.",
          STAFF_INVALID_POSITION: "Enter the job title.",
          STAFF_INVALID_START_DATE: "Enter a valid start date.",
          STAFF_INVALID_DEPARTMENT: "Choose an active department.",
          STAFF_INVALID_ROLE: "Choose what this employee can do in the system.",
          STAFF_INVALID_DEPARTMENT_NAME: "Enter a department name (up to 100 characters).",
          STAFF_EMAIL_REQUIRED: "An email address is needed: it is the employee's sign-in.",
          STAFF_EMAIL_IN_USE: "This email already has a School Desk sign-in. Use a different email address.",
          STAFF_PASSWORD_TOO_SHORT: "The password must be at least 5 characters.",
          STAFF_LOGIN_SHARED:
            "This sign-in is also used at another institution, so its email and password can't be changed here.",
          STAFF_OWNER_PROTECTED: "The institution owner's access can't be changed here.",
          STAFF_CANNOT_CHANGE_SELF: "You can't change or remove your own access.",
          STAFF_NOT_FOUND: "This employee no longer exists. Refresh the list.",
          STALE_EMPLOYEE: "Someone else changed this employee. Close and open it again.",
          STAFF_TERMINATED: "This employee is terminated. Reinstate them first.",
          STAFF_NOT_TERMINATED: "This employee is not terminated.",
          STAFF_REINSTATE_DETAILS_REQUIRED: "Set a department and job title before reinstating.",
          STAFF_DEPARTMENT_EXISTS: "A department with this name already exists.",
          STAFF_DEPARTMENT_IN_USE:
            "This department still has employees. Move them first, or deactivate the department instead.",
          STAFF_DEPARTMENT_NOT_FOUND: "This department no longer exists. Refresh the page.",
          STAFF_INVALID_EMPLOYMENT_TYPE: "Choose whether the employee is official or casual.",
          STAFF_INVALID_TABS: "Those tabs could not be saved. Refresh the page and try again.",
          STAFF_INVALID_ROLE_NAME: "Enter a role name (up to 60 characters).",
          STAFF_INVALID_ACCESS: "Choose the access level the role is based on.",
          STALE_ROLE: "Someone else changed this role. Refresh the page and review it.",
          STAFF_ROLE_EXISTS: "A role with this name already exists.",
          STAFF_ROLE_LOCKED: "Super admin always sees every tab.",
          STAFF_ROLE_BUILT_IN: "Built-in roles cannot be deleted. You can change their tabs instead.",
          STAFF_ROLE_IN_USE: "This role is assigned to employees. Give them another role first.",
          LOGIN_IS_STUDENT: "This sign-in belongs to a student, so it can't also be a staff login.",
          LOGIN_IS_STAFF: "This sign-in belongs to a staff member, so it can't also be a student login.",
          COHORT_NOT_FOUND: "This cohort no longer exists. Refresh the page.",
          STUDENT_NOT_FOUND: "This student no longer exists. Refresh the page.",
          PROFILE_INVALID_PHOTO: "That picture couldn't be used. Choose a JPEG, PNG or WebP photo.",
          DOCUMENT_INVALID_KIND: "Choose what kind of document this is.",
          DOCUMENT_INVALID_NAME: "The file name is too long. Rename the file and try again.",
          DOCUMENT_INVALID_TYPE: "Upload a PDF, JPEG, PNG or WebP file.",
          DOCUMENT_INVALID_FILE: "This file is damaged or isn't the type its name says. Save it again as a PDF or picture.",
          DOCUMENT_TOO_LARGE: "Files can be up to 3 MB.",
          DOCUMENT_NOT_FOUND: "This document no longer exists. Refresh the page.",
          FILE_STORAGE_UNAVAILABLE: "File storage isn't reachable right now. Try again in a few minutes.",
          GRADUATION_INVALID_DATE: "Enter a graduation date that is today or earlier.",
          GRADUATION_INVALID_REASON: "Give a reason (up to 500 characters).",
          GRADUATION_RESULTS_INCOMPLETE: "A selected student doesn't have every exam recorded yet.",
          GRADUATION_FEES_OUTSTANDING: "A selected student still owes fees. Clear the balance first, or a super admin can allow it with a reason.",
          GRADUATION_WAIVER_FORBIDDEN: "Only a super admin can graduate students who still owe fees.",
          GRADUATION_ALREADY: "A selected student has already graduated from this course.",
          GRADUATION_ALREADY_REVOKED: "This certificate is already revoked.",
          GRADUATION_NOT_FOUND: "This certificate no longer exists. Refresh the page.",
          GRADUATION_RESULTS_LOCKED: "This student has graduated, so their results are locked. Revoke the certificate in Alumni to change them.",
          GRADUATION_INVALID_NUMBER: "Enter the certificate number as printed, for example ARB-2026-00012.",
          GRADUATION_INVALID_COMMAND: "This graduation action isn't available.",
          FEE_INVALID_AMOUNT: "Enter an amount greater than zero.",
          FEE_INVALID_DATE: "Enter a payment date that is today or earlier.",
          FEE_INVALID_REFERENCE: "Use letters and numbers only for the payment reference.",
          FEE_INVALID_NOTE: "Keep the note to 200 characters.",
          FEE_INVALID_REASON: "Give a reason, up to 200 characters.",
          FEE_INVALID_PLAN: "Check the instalments: up to 24, each with a date and an amount.",
          FEE_PLAN_DATES: "Give each instalment a later date than the one before it.",
          FEE_PLAN_TOTAL: "The instalments must add up to the student's fee after discounts.",
          FEE_DISCOUNT_NOT_FOUND: "This discount no longer exists. Refresh the page.",
          FEE_DISCOUNT_CANCELLED: "This discount was already cancelled.",
          FEE_EXCEEDS_BALANCE: "This is more than the student owes. Enter the balance or less.",
          FEE_PAYMENT_NOT_FOUND: "This payment no longer exists. Refresh the page.",
          FEE_INVALID_COMMAND: "This fee action isn't available.",
          TUTOR_NOT_LINKED: "Your login isn't linked to an employee record yet. Ask your administrator to set up your employee profile.",
          LESSON_NOT_FOUND: "This lesson no longer exists. Refresh the page.",
          STALE_LESSON: "This lesson changed in another window. Refresh and try again.",
          LESSON_HAS_ATTENDANCE: "Attendance was taken for this lesson, so it can't be deleted. Cancel it instead.",
          LESSON_CANCELLED: "This lesson is cancelled. Set it back to planned to take attendance.",
          LESSON_IN_FUTURE: "Attendance can be taken on the day of the lesson or later.",
          CLASSROOM_INVALID_TIME: "The lesson must end after it starts.",
          CLASSROOM_INVALID_DATE: "Choose a valid date.",
          CLASSROOM_INVALID_WEEKS: "Choose between 1 and 12 weeks.",
          CLASSROOM_INVALID_TOPIC: "Keep the topic under 160 characters.",
          CLASSROOM_INVALID_NOTES: "Keep the notes under 4,000 characters.",
          CLASSROOM_INVALID_ATTENDANCE: "Mark at least one student.",
          CLASSROOM_NOT_IN_COHORT: "A student here is no longer in this cohort. Refresh and try again.",
          CLASSROOM_INVALID_TITLE: "Enter a quiz title (up to 120 characters).",
          CLASSROOM_INVALID_DATES: "The due date must be after the opening date.",
          CLASSROOM_INVALID_QUESTIONS: "Add between 1 and 100 questions.",
          CLASSROOM_INVALID_QUESTION: "Every question needs its question text.",
          CLASSROOM_INVALID_POINTS: "Each question is worth 1 to 100 points.",
          CLASSROOM_INVALID_OPTIONS: "Multiple-choice questions need 2 to 8 different options.",
          CLASSROOM_INVALID_ANSWER: "Choose the correct answer for every question.",
          CLASSROOM_INVALID_ANSWERS: "Some answers are not valid. Refresh the quiz and try again.",
          CLASSROOM_INVALID_MARKS: "Marks must be whole points up to each question's value.",
          CLASSROOM_INVALID_FEEDBACK: "Keep feedback under 2,000 characters.",
          QUIZ_NOT_FOUND: "This quiz is no longer available.",
          STALE_QUIZ: "This quiz changed in another window. Refresh and try again.",
          STALE_SUBMISSION: "This submission changed in another window. Refresh and try again.",
          SUBMISSION_NOT_FOUND: "This submission no longer exists.",
          QUIZ_HAS_SUBMISSIONS: "Students have already answered this quiz, so its questions can't change.",
          QUIZ_UNCHANGED: "The quiz is already in that state.",
          QUIZ_NOT_OPEN: "This quiz isn't open yet.",
          QUIZ_CLOSED: "This quiz is closed.",
          QUIZ_ALREADY_SUBMITTED: "You've already submitted this quiz.",
          QUIZ_NOT_STARTED: "Press Start to begin this timed quiz.",
          QUIZ_TIME_UP: "Time ran out on this quiz, so answers can no longer be sent.",
          QUIZ_NOT_TIMED: "This quiz has no time limit. Answer it and submit.",
          CLASSROOM_INVALID_TIME_LIMIT: "Set a time limit between 1 and 600 minutes, or leave it empty.",
          PROFILE_WRONG_PASSWORD: "Your current password is incorrect.",
          PROFILE_INVALID_NAME: "Enter your name (up to 120 characters).",
          COHORT_INVALID_NAME: "Enter a cohort name (up to 80 characters).",
          COHORT_INVALID_COURSE: "Choose an active course for the cohort.",
          COHORT_INVALID_TUTOR: "Choose a tutor from the list: an employee with the Tutor role.",
          COHORT_INVALID_SCHEDULE: "The timetable label can be up to 30 characters.",
          COHORT_INVALID_DAYS: "Choose at least one class day.",
          COHORT_INVALID_TIME: "Enter class times, with the end after the start.",
          COHORT_INVALID_DATES: "Check the dates: the end date can't be before the start date.",
          COHORT_INVALID_CAPACITY: "Capacity must be a whole number from 1, or left blank for no limit.",
          COHORT_NAME_TAKEN: "Another active cohort already has this name.",
          COHORT_ARCHIVED: "This cohort is archived. Restore it before adding students.",
          COHORT_FULL: "This cohort is full. Raise its capacity or choose another cohort.",
          COHORT_CAPACITY_BELOW_STUDENTS: "The cohort already has more students than that capacity.",
          COHORT_HAS_STUDENTS: "Remove or transfer the cohort's students before deleting it.",
          COHORT_STUDENT_NOT_IN_COURSE: "That student isn't enrolled in this cohort's course.",
          COHORT_ALREADY_MEMBER: "That student is already in this cohort.",
          COHORT_STUDENT_IN_OTHER_COHORT: "That student is already in another cohort for this course. Transfer them instead.",
          COHORT_DIFFERENT_COURSE: "A cohort only holds students of its own course.",
          COHORT_MEMBER_NOT_FOUND: "That student is no longer in this cohort. Refresh the page.",
          COHORT_UNCHANGED: "The cohort is already in that state.",
          STALE_COHORT: "Someone else changed this cohort. Close it and open it again.",
          COURSE_SCORE_INVALID:
            "Enter scores as percentages from 0 to 100, with at most two decimal places.",
        } as Record<string, string>
      )[error.code] ??
      "The server could not complete the request. Please try again.")
    : "Could not reach School Desk. Check your connection and try again.";
