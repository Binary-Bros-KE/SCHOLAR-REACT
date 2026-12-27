// Graduation certificates: what the office prints and the student sees on their dashboard.
export type Graduation = {
  id: string;
  studentId: string;
  certificateNumber: string;
  graduatedOn: string;
  finalScore: number | null;
  payload: {
    studentName: string;
    admissionNumber: string;
    courseName: string;
    duration: string;
    cohortName: string;
    exams: { name: string; weight: number; score: number | null }[];
    feesWaived?: { balanceMinor: string; reason: string };
  };
  status: "graduated" | "revoked";
  revokedAt: string | null;
  revokeReason?: string | null;
  revokedBy?: string | null;
  graduatedBy?: string | null;
  createdAt: string;
  courseId: string;
  cohortId: string | null;
};
export type CertificateInstitution = { name: string; abbreviation: string; logo: string; location: string; slug: string };

export const longDate = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
export const verifyUrl = (slug: string) => `${location.origin}/verify/${slug}`;

export function Certificate({ graduation: g, institution: i }: { graduation: Graduation; institution: CertificateInstitution }) {
  return (
    <article className="certificate-sheet" aria-label={`Certificate ${g.certificateNumber}`}>
      <div className="certificate-frame">
        {g.status === "revoked" && <span className="certificate-void">Revoked</span>}
        <header>
          {i.logo && <img src={i.logo} alt="" className="certificate-logo" />}
          <h2>{i.name}</h2>
          {i.location && <p>{i.location}</p>}
        </header>
        <p className="certificate-title">Certificate of Completion</p>
        <p>This is to certify that</p>
        <p className="certificate-name">{g.payload.studentName}</p>
        <p>
          Admission number {g.payload.admissionNumber}, has successfully completed the
        </p>
        <p className="certificate-course">{g.payload.courseName}</p>
        <p>
          {g.payload.duration ? `a ${g.payload.duration} course` : "course"}
          {g.finalScore !== null ? `, with a final score of ${g.finalScore}%` : ""}.
        </p>
        <p className="certificate-date">Awarded on {longDate(g.graduatedOn)}</p>
        <div className="certificate-signatures">
          <span>Principal</span>
          <span>Academic registrar</span>
        </div>
        <footer>
          <span>Certificate no. {g.certificateNumber}</span>
          {i.slug && <span>Check this certificate at {verifyUrl(i.slug)}</span>}
        </footer>
      </div>
    </article>
  );
}
