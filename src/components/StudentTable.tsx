import type { Workspace } from "../lib/api";
import { Icon } from "./Icon";
export function StudentTable({
  students,
}: {
  students: Workspace["students"];
}) {
  return students.length ? (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Student</th>
            <th>Admission number</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {students.map((s) => (
            <tr key={s.id}>
              <td>
                <span className="student-cell">
                  <span className="small-avatar">
                    {s.firstName[0]}
                    {s.lastName[0]}
                  </span>
                  <strong>
                    {s.firstName} {s.lastName}
                  </strong>
                </span>
              </td>
              <td className="admission-number">{s.admissionNumber}</td>
              <td>
                <span className={"badge " + (s.active ? "" : "inactive")}>
                  {s.active ? "Active" : "Archived"}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <div className="empty-state">
      <Icon name="users" size={30} />
      <h3>No student records to show</h3>
      <p>
        Records will appear here when they are available within your assigned
        access.
      </p>
    </div>
  );
}
