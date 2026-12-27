import { useRef, useState } from "react";
import type { Choice } from "../../lib/api";
import { Card } from "../../components/Card";
import { isTone } from "../../lib/tones";
import { useDialog, useLoad, when, type Learning } from "../../lib/classroom";
import { Certificate, longDate, type CertificateInstitution, type Graduation } from "../../lib/certificates";

// Exam results against the course's weighted scheme, quiz results, and the certificate once graduated.
export function StudentResults({ choice, onAccessDenied }: { choice: Choice; onAccessDenied: () => void }) {
  const { data, error } = useLoad<Learning>(choice, "/web/learning", {}, 0, onAccessDenied);
  const mine = useLoad<{ certificates: Graduation[]; institution: CertificateInstitution }>(choice, "/web/my-certificates", {}, 0, onAccessDenied);
  const [open, setOpen] = useState<Graduation | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  useDialog(ref, Boolean(open));
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading your results…</p>;
  const quizzes = data.quizzes.filter((q) => q.percent !== null);
  return (
    <div className="institution-feature classroom">
      {!data.results.length && (
        <section className="panel application-empty">
          <h3>No results yet</h3>
          <p>Your exam results appear here once you're in a cohort and your tutor records them.</p>
        </section>
      )}
      {data.results.map((r) => (
        <Card key={r.courseId} tone={isTone(r.courseColor) ? r.courseColor : "blue"} as="section" className="classroom-results">
          <header>
            <div>
              <span className="classroom-cohort-course">Course</span>
              <h2>{r.courseName}</h2>
            </div>
            <div className="classroom-final">
              <span>{r.grade.complete ? "Final grade" : "Grade so far"}</span>
              <strong>
                {r.grade.provisionalScore === null ? "—" : `${r.grade.complete ? r.grade.finalScore : r.grade.provisionalScore}%`}
              </strong>
              <span>
                {r.grade.recorded} of {r.grade.total} exams
              </span>
            </div>
          </header>
          <div className="table-scroll">
            <table className="application-table classroom-table">
              <thead>
                <tr>
                  <th>Exam</th>
                  <th>Weight</th>
                  <th>Score</th>
                </tr>
              </thead>
              <tbody>
                {r.exams.map((e) => (
                  <tr key={e.id}>
                    <td data-label="Exam">
                      <strong>{e.name}</strong>
                    </td>
                    <td data-label="Weight">{e.weight}%</td>
                    <td data-label="Score">{e.score === null ? <span className="text-secondary">Not recorded</span> : `${e.score}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(() => {
            const cert = mine.data?.certificates.find((g) => g.courseId === r.courseId);
            return cert ? (
              <div className="classroom-certificate is-issued">
                <div>
                  <strong>Certificate {cert.certificateNumber}</strong>
                  <span className="text-secondary">Graduated {longDate(cert.graduatedOn)}</span>
                </div>
                <button type="button" onClick={() => setOpen(cert)}>
                  View certificate
                </button>
              </div>
            ) : (
              <div className="classroom-certificate">
                <strong>Certificate</strong>
                <span className="text-secondary">
                  {r.grade.complete ? "Your certificate is issued when you graduate." : "Complete all exams to qualify for your certificate."}
                </span>
              </div>
            );
          })()}
        </Card>
      ))}
      <section className="panel">
        <h2>Quiz results</h2>
        {quizzes.length ? (
          <div className="table-scroll">
            <table className="application-table classroom-table">
              <thead>
                <tr>
                  <th>Quiz</th>
                  <th>Submitted</th>
                  <th>Score</th>
                </tr>
              </thead>
              <tbody>
                {quizzes.map((q) => (
                  <tr key={q.id}>
                    <td data-label="Quiz">
                      <strong>{q.title}</strong>
                      <span>{q.cohortName}</span>
                    </td>
                    <td data-label="Submitted">{when(q.submittedAt)}</td>
                    <td data-label="Score">
                      {q.score}/{q.totalPoints} · {q.percent}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="classroom-empty-line">Quiz results show here once your tutor releases them.</p>
        )}
      </section>
      <dialog ref={ref} className="web-dialog application-dialog classroom-dialog fee-print certificate-dialog" aria-label="Certificate" onClose={(e) => e.target === e.currentTarget && setOpen(null)}>
        {open && mine.data && (
          <div className="classroom-dialog-body">
            <header className="course-dialog-header no-print">
              <div>
                <h2>Your certificate</h2>
              </div>
              <button type="button" className="text-button" aria-label="Close" onClick={() => setOpen(null)}>
                ✕
              </button>
            </header>
            <Certificate graduation={open} institution={mine.data.institution} />
            <div className="application-actions no-print">
              <button type="button" onClick={() => window.print()}>
                Print certificate
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
