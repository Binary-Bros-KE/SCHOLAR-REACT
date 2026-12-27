import { request, type Choice } from "./api";

export type Department = { id: string; name: string; active: boolean; staff: number };
export type Employee = {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  departmentId: string | null;
  position: string | null;
  employmentType: "official" | "casual";
  status: string;
  startDate: string | null;
  endDate: string | null;
  version: number;
  userId: string | null;
  canAccess: boolean;
  membershipRole: string | null;
  role: string | null;
  roleId: string | null;
  roleName: string | null;
};
export type StaffRole = {
  id: string;
  key: string | null;
  name: string;
  access: string;
  tabs: string[] | null;
  version: number;
  staff: number;
};
export type StaffList = {
  rows: Employee[];
  hasMore: boolean;
  stats: { current: number; ended: number; access: number; official: number; casual: number };
  departments: Department[];
  roles: StaffRole[];
  accessLevels: string[];
};
export const contextQuery = (choice: Choice) =>
  new URLSearchParams({
    schoolId: choice.schoolId,
    workspace: choice.workspace,
    legacy: String(choice.legacy),
  }).toString();
// Each call is a single attempt with its own operation ID; callers retry by calling again.
export function staffCommand<T>(
  choice: Choice,
  csrf: string,
  command: { action: string; id?: string; version?: number; input: Record<string, unknown> },
) {
  return request<T>("/web/staff/commands?" + contextQuery(choice), {
    method: "POST",
    csrf,
    body: { operationId: crypto.randomUUID(), ...command },
  });
}
