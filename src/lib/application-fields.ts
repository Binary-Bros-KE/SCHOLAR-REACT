export type ApplicationField = {
  key: string;
  label: string;
  type?: string;
  required?: boolean;
  options?: string[];
  full?: boolean;
  max?: number;
  placeholder?: string;
  readOnly?: boolean;
};
export const APPLICATION_SECTIONS: {
  title: string;
  fields: ApplicationField[];
}[] = [
  {
    title: "Personal information",
    fields: [
      { key: "firstName", label: "First name", required: true, max: 80 },
      { key: "lastName", label: "Last name", required: true, max: 80 },
      {
        key: "email",
        label: "Email address",
        type: "email",
        required: true,
        max: 254,
      },
      {
        key: "phone",
        label: "Phone number",
        type: "tel",
        required: true,
        max: 40,
        placeholder: "+254 700 000 000",
      },
      {
        key: "birthDate",
        label: "Date of birth",
        type: "date",
        required: true,
      },
      {
        key: "gender",
        label: "Gender",
        required: true,
        options: ["Male", "Female", "Other", "Prefer not to say"],
      },
      {
        key: "nationality",
        label: "Nationality / citizenship",
        required: true,
        max: 80,
        placeholder: "e.g. Kenyan",
      },
      {
        key: "nationalId",
        label: "ID / passport number",
        required: true,
        max: 40,
      },
      {
        key: "religion",
        label: "Religion",
        max: 80,
        placeholder: "e.g. Christian, Muslim",
      },
      {
        key: "address",
        label: "Residential / postal address",
        full: true,
        max: 300,
      },
    ],
  },
  {
    title: "Academic information",
    fields: [
      {
        key: "qualification",
        label: "Highest academic qualification",
        required: true,
        options: [
          "Primary education",
          "Secondary education / KCSE",
          "Certificate",
          "Diploma",
          "Bachelor’s degree",
          "Postgraduate qualification",
          "Other",
        ],
      },
      {
        key: "grade",
        label: "Grade / score attained",
        required: true,
        max: 80,
        placeholder: "e.g. D+, C, A− or equivalent",
      },
      {
        key: "previousInstitution",
        label: "Previous school / institution",
        max: 200,
      },
      { key: "completionYear", label: "Year of completion", type: "number" },
      {
        key: "qualificationOther",
        label: "Other qualification details",
        max: 300,
        full: true,
      },
    ],
  },
  {
    title: "Course & intake information",
    fields: [
      {
        key: "courseId",
        label: "Course you are applying for",
        type: "course",
        required: true,
        full: true,
      },
      {
        key: "preferredStartDate",
        label: "Preferred start date",
        type: "date",
        required: true,
      },
      // Month and year are filled from the preferred start date, so they always agree with it.
      {
        key: "intakeMonth",
        label: "Preferred intake month",
        required: true,
        readOnly: true,
        placeholder: "Filled from the start date",
      },
      {
        key: "intakeYear",
        label: "Preferred intake year",
        required: true,
        readOnly: true,
        placeholder: "Filled from the start date",
      },
      {
        key: "classTime",
        label: "Preferred class time",
        required: true,
        options: ["Morning", "Afternoon", "Evening", "Weekend", "Other"],
      },
      {
        key: "trainingMode",
        label: "Mode of training",
        required: true,
        options: ["Physical classes", "Online classes", "Hybrid / blended"],
      },
    ],
  },
  {
    title: "How you found us",
    fields: [
      {
        key: "referralSources",
        label: "How did you learn about us?",
        type: "multiselect",
        required: true,
        full: true,
        options: [
          "Instagram",
          "Facebook",
          "TikTok",
          "Through a friend",
          "Website / search engine",
          "Other",
        ],
      },
      {
        key: "referralOther",
        label: "Other source / referral details",
        max: 300,
        full: true,
      },
    ],
  },
  {
    title: "Financial information",
    fields: [
      {
        key: "feePayer",
        label: "Who will pay your fees?",
        required: true,
        options: ["Self", "Parent / guardian", "Employer", "Sponsor", "Other"],
      },
      {
        key: "feePayerName",
        label: "Fee payer name",
        required: true,
        max: 160,
      },
      {
        key: "feePayerPhone",
        label: "Fee payer phone number",
        type: "tel",
        required: true,
        max: 40,
      },
      {
        key: "feePayerEmail",
        label: "Fee payer email address",
        type: "email",
        max: 254,
      },
      {
        key: "feePayerOther",
        label: "Fee payer / sponsorship details",
        max: 300,
        full: true,
      },
    ],
  },
  {
    title: "Next of kin",
    fields: [
      {
        key: "nextOfKinName",
        label: "Next of kin name",
        required: true,
        max: 160,
      },
      {
        key: "nextOfKinRelationship",
        label: "Next of kin relationship",
        required: true,
        max: 80,
        placeholder: "e.g. Mother, Father, Sibling",
      },
      {
        key: "nextOfKinPhone",
        label: "Next of kin phone number",
        type: "tel",
        required: true,
        max: 40,
      },
      {
        key: "nextOfKinEmail",
        label: "Next of kin email address",
        type: "email",
        max: 254,
      },
    ],
  },
  {
    title: "Emergency contact information",
    fields: [
      {
        key: "emergencyFirstName",
        label: "Emergency contact first name",
        required: true,
        max: 80,
      },
      {
        key: "emergencyLastName",
        label: "Emergency contact last name",
        required: true,
        max: 80,
      },
      {
        key: "emergencyRelationship",
        label: "Emergency contact relationship",
        required: true,
        max: 80,
        placeholder: "e.g. Parent, Spouse, Sibling",
      },
      {
        key: "emergencyPhone",
        label: "Emergency contact phone number",
        type: "tel",
        required: true,
        max: 40,
      },
    ],
  },
  {
    title: "Additional information",
    fields: [
      {
        key: "message",
        label: "Additional information",
        type: "textarea",
        max: 2000,
        full: true,
        placeholder:
          "Anything else you would like the admissions team to know.",
      },
    ],
  },
];
export type ApplicationDraft = Record<string, string | boolean | string[]>;
export function blankApplication(): ApplicationDraft {
  return Object.fromEntries([
    ...APPLICATION_SECTIONS.flatMap((s) =>
      s.fields.map((f) => [f.key, f.type === "multiselect" ? [] : ""]),
    ),
    ["consent", false],
    ["rulesAccepted", false],
    ["mediaConsent", false],
    ["emergencySameAsNextOfKin", true],
    ["website", ""],
  ]);
}
export const SELF_PAYER_FIELDS = ["feePayerName", "feePayerPhone", "feePayerEmail"];
export const EMERGENCY_FIELDS = [
  "emergencyFirstName",
  "emergencyLastName",
  "emergencyRelationship",
  "emergencyPhone",
];
// Values the applicant already gave: their own details when paying fees themselves,
// and the next of kin as emergency contact unless they choose someone else.
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
export function deriveApplication(d: ApplicationDraft): ApplicationDraft {
  const out = { ...d };
  // The preferred start date is the single source of the intake month and year.
  const start = String(d.preferredStartDate ?? "");
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(start);
  out.intakeMonth = valid ? (MONTHS[Number(start.slice(5, 7)) - 1] ?? "") : "";
  out.intakeYear = valid ? start.slice(0, 4) : "";
  if (d.feePayer === "Self") {
    out.feePayerName = [d.firstName, d.lastName]
      .map((x) => String(x ?? "").trim())
      .filter(Boolean)
      .join(" ");
    out.feePayerPhone = d.phone;
    out.feePayerEmail = d.email;
  }
  if (d.emergencySameAsNextOfKin === true) {
    const [first = "", ...rest] = String(d.nextOfKinName ?? "")
      .trim()
      .split(/\s+/);
    out.emergencyFirstName = first;
    out.emergencyLastName = rest.join(" ");
    out.emergencyRelationship = d.nextOfKinRelationship;
    out.emergencyPhone = d.nextOfKinPhone;
  }
  return out;
}
