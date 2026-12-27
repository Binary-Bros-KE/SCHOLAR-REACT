import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  APPLICATION_SECTIONS,
  EMERGENCY_FIELDS,
  SELF_PAYER_FIELDS,
  blankApplication,
  deriveApplication,
  type ApplicationField,
} from "../lib/application-fields";
import { request, ApiError } from "../lib/api";
import { notify } from "../lib/notifications";
import { applyTheme, DEFAULT_THEME, type AppearanceRecord } from "../lib/theme";
type Form = {
  school: { name: string; slug: string; appearance: AppearanceRecord };
  courses: { id: string; name: string; duration: string }[];
};
export function PublicApplication({ slug }: { slug: string }) {
  const [data, setData] = useState<Form | null>(null),
    [draft, setDraft] = useState(blankApplication),
    [error, setError] = useState(""),
    [submitError, setSubmitError] = useState(""),
    [busy, setBusy] = useState(false),
    // After the first submit attempt, missing or invalid fields turn red.
    [attempted, setAttempted] = useState(false),
    [reference, setReference] = useState("");
  const pending = useRef<{ body: string; operationId: string } | null>(null);
  const embedded = new URLSearchParams(location.search).get("embed") === "1";
  useLayoutEffect(
    () => applyTheme(data?.school.appearance.theme ?? DEFAULT_THEME),
    [data],
  );
  useEffect(() => {
    const c = new AbortController();
    request<Form>("/web/public/applications?" + new URLSearchParams({ slug }), {
      signal: c.signal,
    })
      .then(setData)
      .catch(() => {
        if (!c.signal.aborted)
          setError(
            "The application page is unavailable. Please contact the institution or try again later.",
          );
      });
    return () => c.abort();
  }, [slug]);
  // Submit errors sit beside the submit button, where the applicant is looking.
  function failSubmit(message: string) {
    setSubmitError(message);
    notify.error(message);
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setAttempted(true);
    if (!(draft.referralSources as string[]).length) {
      failSubmit("Please select how you learned about the institution.");
      document
        .querySelector(".application-referrals")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setBusy(true);
    setSubmitError("");
    const submission = deriveApplication(draft);
    const body = JSON.stringify(submission);
    if (pending.current?.body !== body)
      pending.current = { body, operationId: crypto.randomUUID() };
    try {
      const r = await request<{ reference: string }>(
        "/web/public/applications?" + new URLSearchParams({ slug }),
        {
          method: "POST",
          body: { ...submission, operationId: pending.current.operationId },
        },
      );
      setReference(r.reference);
      notify.success("Application submitted.");
    } catch (e) {
      failSubmit(
        e instanceof ApiError && e.code === "RATE_LIMITED"
          ? "Too many attempts. Please wait a minute and try again."
          : e instanceof ApiError && e.code === "APPLICATION_COURSE_UNAVAILABLE"
            ? "This course is no longer accepting applications. Please reload the page and choose another course."
            : "We could not submit your application. Please check your details and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  function renderField(field: ApplicationField) {
    const { key, label, type, required, options, readOnly } = field;
    const value = String(deriveApplication(draft)[key] ?? "");
    // Paying fees yourself reuses your own details above, so those fields are locked.
    const locked =
      readOnly || (draft.feePayer === "Self" && SELF_PAYER_FIELDS.includes(key));
    const update = (next: string) =>
      setDraft((previous) => ({ ...previous, [key]: next }));
    const today = new Date().toISOString().slice(0, 10),
      year = Number(today.slice(0, 4));
    if (type === "multiselect")
      return (
        <fieldset
          className={`application-referrals application-full ${attempted && required && !(draft[key] as string[]).length ? "is-invalid" : ""}`}
          key={key}
        >
          <legend>
            {label}
            {required && <span className="required-mark"> *</span>}
          </legend>
          <div>
            {options?.map((option) => (
              <label key={option}>
                <input
                  type="checkbox"
                  checked={(draft[key] as string[]).includes(option)}
                  onChange={(e) =>
                    setDraft((previous) => ({
                      ...previous,
                      [key]: e.target.checked
                        ? [...(previous[key] as string[]), option]
                        : (previous[key] as string[]).filter(
                            (s) => s !== option,
                          ),
                    }))
                  }
                />
                <span>{option}</span>
              </label>
            ))}
          </div>
          {!(draft[key] as string[]).length && (
            <span className="text-secondary">Choose at least one source.</span>
          )}
        </fieldset>
      );
    return (
      <label key={key} className={field.full ? "application-full" : ""}>
        <span>
          {label}
          {required && <span className="required-mark"> *</span>}
        </span>
        {type === "course" ? (
          <select
            required
            aria-label={label + (required ? " *" : "")}
            value={value}
            onChange={(e) => update(e.target.value)}
          >
            <option value="">Select a course</option>
            {data?.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.duration ? " · " + c.duration : ""}
              </option>
            ))}
          </select>
        ) : options ? (
          <select
            required={required}
            aria-label={label + (required ? " *" : "")}
            value={value}
            onChange={(e) => update(e.target.value)}
          >
            <option value="">Select {label.toLowerCase()}</option>
            {options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        ) : type === "textarea" ? (
          <textarea
            rows={4}
            maxLength={field.max}
            placeholder={field.placeholder}
            value={value}
            onChange={(e) => update(e.target.value)}
          />
        ) : (
          <input
            required={required}
            readOnly={locked}
            tabIndex={locked ? -1 : undefined}
            type={type ?? "text"}
            maxLength={field.max}
            placeholder={field.placeholder}
            value={value}
            onChange={(e) => update(e.target.value)}
            min={
              key === "birthDate"
                ? "1900-01-01"
                : key === "preferredStartDate"
                  ? today
                  : key === "completionYear"
                    ? 1900
                    : undefined
            }
            max={
              key === "birthDate"
                ? today
                : key === "completionYear"
                  ? year
                  : undefined
            }
            step={type === "number" ? 1 : undefined}
          />
        )}
      </label>
    );
  }
  return (
    <main
      className={`public-application ${embedded ? "public-application-embedded" : ""}`}
    >
      {!embedded && (
        <header className="application-public-header">
          <img src="/scholar-icon.png" alt="Scholar" />
          <span>STUDENT APPLICATIONS</span>
        </header>
      )}
      <div className="application-landing">
        {!embedded && (
          <aside className="application-intro">
            <span className="eyebrow">BEGIN YOUR JOURNEY</span>
            <h1>Apply now</h1>
            <p>Join {data?.school.name ?? "your institution"}.</p>
          </aside>
        )}
        <section className="application-form-card">
          {!reference && (
            <>
              <span className="eyebrow">
                {data?.school.name ?? "ADMISSIONS"}
              </span>
              <h2>Apply to study with us</h2>
            </>
          )}
          {reference ? (
            <div role="status" className="application-success">
              <span className="application-success-icon" aria-hidden="true">
                <svg viewBox="0 0 52 52">
                  <circle cx="26" cy="26" r="24" />
                  <path d="M15 27l7.5 7.5L37 19" />
                </svg>
              </span>
              <span className="eyebrow">{data?.school.name}</span>
              <h2>Application received</h2>
              <p>
                Thank you
                {String(draft.firstName).trim() &&
                  ", " + String(draft.firstName).trim()}
                ! Your application has been
                sent to {data?.school.name}. The admissions team will contact
                you using the details you provided.
              </p>
              <div className="application-receipt">
                <strong>Your application reference</strong>
                <code>{reference}</code>
              </div>
              <p>
                Keep this reference for any enquiries. Submitting an application
                does not confirm admission.
              </p>
            </div>
          ) : (
            <>
              <p className="text-secondary">
                Complete the form below. Fields marked{" "}
                <span className="required-mark">*</span> are required.
              </p>
              {error && (
                <p className="application-error" role="alert">
                  {error}
                </p>
              )}
              {!data ? (
                !error && <p role="status">Loading application form…</p>
              ) : data.courses.length === 0 ? (
                <p>
                  No courses are currently open for applications. Please contact
                  the institution.
                </p>
              ) : (
                <form
                  className={attempted ? "was-submitted" : ""}
                  onSubmit={submit}
                  // The browser jumps to the first invalid field; say why.
                  onInvalidCapture={() => {
                    setAttempted(true);
                    notify.error("Please complete the highlighted required fields.");
                  }}
                >
                  <fieldset disabled={busy} className="application-fields">
                    {APPLICATION_SECTIONS.map((section) => (
                      <section
                        className="application-section application-full"
                        key={section.title}
                      >
                        <h3>{section.title}</h3>
                        {section.fields.some((f) => f.key === "emergencyFirstName") && (
                          <label className="application-consent application-same-as">
                            <input
                              type="checkbox"
                              checked={draft.emergencySameAsNextOfKin === true}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  emergencySameAsNextOfKin: e.target.checked,
                                })
                              }
                            />
                            <span>Same as next of kin</span>
                          </label>
                        )}
                        {section.fields.some((f) => f.key === "emergencyFirstName") &&
                          draft.emergencySameAsNextOfKin === true && (
                            <p className="application-same-as-note">
                              We will contact your next of kin in an emergency.
                              Untick this to give a different person.
                            </p>
                          )}
                        <div className="application-section-fields">
                          {section.fields
                            .filter(
                              (field) =>
                                draft.emergencySameAsNextOfKin !== true ||
                                !EMERGENCY_FIELDS.includes(field.key),
                            )
                            .map((field) => renderField(field))}
                        </div>
                      </section>
                    ))}
                    <section className="application-section application-full application-declarations">
                      <h3>Rules, declarations & consent</h3>
                      <div className="application-rules">
                        <h4>Applicant declaration</h4>
                        <p>
                          Please provide accurate information. The institution
                          may request supporting documents to verify your
                          application. Admission is subject to the institution's
                          review and published entry requirements, fees, rules
                          and regulations.
                        </p>
                      </div>
                      {(
                        [
                          [
                            "rulesAccepted",
                            "I confirm that the information provided is accurate and agree to follow the institution's published rules and regulations if admitted.",
                            true,
                          ],
                          [
                            "consent",
                            "I agree that " +
                              data.school.name +
                              " may use these details to review my application and contact me about admission.",
                            true,
                          ],
                          [
                            "mediaConsent",
                            "I agree that " +
                              data.school.name +
                              " may photograph or record me during classes, events or training sessions and use my image, voice or work in digital and printed marketing materials, including its website, social media and brochures. I understand that I may withdraw this consent by contacting the institution.",
                            false,
                          ],
                        ] as const
                      ).map(([key, label, required]) => (
                        <label className="application-consent" key={key}>
                          <input
                            type="checkbox"
                            required={required}
                            checked={draft[key] === true}
                            onChange={(e) =>
                              setDraft({ ...draft, [key]: e.target.checked })
                            }
                          />
                          <span>
                            {key === "mediaConsent" && (
                              <strong>
                                Marketing & media consent (optional)
                                <br />
                              </strong>
                            )}
                            {label}
                            {required && (
                              <span className="required-mark"> *</span>
                            )}
                          </span>
                        </label>
                      ))}
                    </section>
                    <label className="application-trap" aria-hidden="true">
                      Website
                      <input
                        tabIndex={-1}
                        autoComplete="off"
                        value={String(draft.website)}
                        onChange={(e) =>
                          setDraft({ ...draft, website: e.target.value })
                        }
                      />
                    </label>
                    {submitError && (
                      <p
                        className="application-error application-full"
                        role="alert"
                      >
                        {submitError}
                      </p>
                    )}
                    <button className="application-full" type="submit">
                      {busy ? "Submitting…" : "Submit application →"}
                    </button>
                  </fieldset>
                </form>
              )}
            </>
          )}
          <footer className="application-powered">Powered by School Desk</footer>
        </section>
      </div>
    </main>
  );
}
