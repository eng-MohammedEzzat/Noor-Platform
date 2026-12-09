import { hashPassword } from '../../backend/src/modules/auth/credentials.js';

export const courseTestPassword = 'course-example-123';

export async function createCourseFixtures(db) {
  const { rows: [school, otherSchool] } = await db.query(
    "INSERT INTO schools (name) VALUES ('East School'), ('West School') RETURNING id",
  );
  const { rows: [classroom, unassignedClass, otherClass] } = await db.query(
    "INSERT INTO classes (school_id, name) VALUES ($1, 'Grade 8'), ($1, 'Grade 9'), ($2, 'West Class') RETURNING id",
    [school.id, otherSchool.id],
  );
  const password = await hashPassword(courseTestPassword);
  async function account(name, role, classId) {
    const email = name.toLowerCase() + '@example.test';
    const { rows: [user] } = await db.query(
      'INSERT INTO accounts (email, display_name, password_hash, email_verified_at) VALUES ($1, $2, $3, now()) RETURNING id',
      [email, name, password],
    );
    await db.query('INSERT INTO school_memberships (school_id, user_id, role) VALUES ($1, $2, $3)', [school.id, user.id, role]);
    if (classId) {
      const table = role === 'teacher' ? 'class_teachers' : 'class_students';
      await db.query(`INSERT INTO ${table} (school_id, class_id, user_id) VALUES ($1, $2, $3)`, [school.id, classId, user.id]);
    }
    return { id: user.id, email };
  }
  const teacher = await account('Teacher', 'teacher', classroom.id);
  const otherTeacher = await account('Colleague', 'teacher', classroom.id);
  const student = await account('Student', 'student', classroom.id);
  const otherStudent = await account('Classmate', 'student', unassignedClass.id);
  return { school, otherSchool, classroom, unassignedClass, otherClass, teacher, otherTeacher, student, otherStudent };
}
