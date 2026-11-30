import type { Pool } from 'pg';

export async function createSchoolFixtures(pool: Pool) {
  const schools = await pool.query<{ id: string; name: string }>(
    "INSERT INTO schools (name) VALUES ('Al Amal'), ('Al Noor') RETURNING id, name",
  );
  const schoolA = schools.rows[0].id;
  const schoolB = schools.rows[1].id;
  const account = await pool.query<{ id: string }>(
    "INSERT INTO accounts (email, display_name) VALUES ('sara@example.test', 'Sara') RETURNING id",
  );
  const studentB = account.rows[0].id;
  await pool.query(
    "INSERT INTO school_memberships (school_id, user_id, role) VALUES ($1, $2, 'student')",
    [schoolB, studentB],
  );
  const classroom = await pool.query<{ id: string }>(
    "INSERT INTO classes (school_id, name) VALUES ($1, 'Grade 8A') RETURNING id",
    [schoolA],
  );
  return { schoolA, schoolB, studentB, classA: classroom.rows[0].id };
}
