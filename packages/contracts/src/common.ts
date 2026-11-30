export type Actor = { userId: string };
export type SchoolRole = 'admin' | 'teacher' | 'student';
export type SchoolScope = Actor & { schoolId: string; role: SchoolRole };
export type ApiError = {
  code: string;
  messageKey: string;
  fieldErrors?: Record<string, string>;
};
