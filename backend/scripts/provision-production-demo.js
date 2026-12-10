import { createHash, randomBytes } from 'node:crypto';
import { createPrisma } from '../src/db/prisma.js';
import { hashPassword } from '../src/modules/auth/credentials.js';
import { emailMatch } from '../src/modules/auth/repository.js';

const schoolId = process.env.PLATFORM_SCHOOL_ID?.toLowerCase();
const rotate = process.argv.slice(2).includes('--rotate');
if (process.env.NODE_ENV !== 'production') throw new Error('This command is only for production.');
if (!schoolId || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(schoolId)) {
  throw new Error('Set PLATFORM_SCHOOL_ID to the active school UUID.');
}
if (process.argv.slice(2).some((arg) => arg !== '--rotate')) throw new Error('Unknown argument.');

function demoId(key) {
  const hex = createHash('sha256').update(`production-demo:${schoolId}:${key}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const classId = demoId('class');
const accounts = [
  { role: 'teacher', name: 'معلم تجريبي', email: `teacher-${schoolId.slice(0, 8)}@noor.demo.test` },
  { role: 'student', name: 'طالب تجريبي', email: `student-${schoolId.slice(0, 8)}@noor.demo.test` },
].map((account) => ({ ...account, id: demoId(account.role) }));

const prisma = createPrisma();
try {
  const school = await prisma.schools.findUnique({ where: { id: schoolId }, select: { id: true, name: true } });
  if (!school) throw new Error('Bootstrap the configured school before creating demo accounts.');
  const adminCount = await prisma.school_memberships.count({
    where: { school_id: schoolId, role: 'admin', status: 'active' },
  });
  if (!adminCount) throw new Error('The school needs an active administrator first.');

  const existing = await Promise.all(accounts.map(async (account) => {
    const byId = await prisma.accounts.findUnique({ where: { id: account.id }, select: { id: true, email: true } });
    const byEmail = await prisma.accounts.findFirst({ where: { email: emailMatch(account.email) }, select: { id: true } });
    if ((byId && byId.email !== account.email) || (byEmail && byEmail.id !== account.id)) {
      throw new Error(`Demo account identifier conflict for ${account.role}.`);
    }
    const member = byId && await prisma.school_memberships.findUnique({
      where: { school_id_user_id: { school_id: schoolId, user_id: account.id } },
      select: { role: true, status: true },
    });
    if (byId && (!member || member.role !== account.role || member.status !== 'active')) {
      throw new Error(`Unexpected demo membership for ${account.role}.`);
    }
    return Boolean(byId);
  }));
  if (existing.some(Boolean) && !existing.every(Boolean)) {
    throw new Error('Only some demo accounts exist. Resolve the partial setup before retrying.');
  }
  if (existing.every(Boolean)) {
    const demoClass = await prisma.classes.findUnique({
      where: { id: classId }, select: { school_id: true },
    });
    if (demoClass?.school_id !== schoolId) throw new Error('The demo class is missing or belongs to another school.');
  }
  if (existing.every(Boolean) && !rotate) {
    console.log('Demo accounts already exist. Run with --rotate to issue new passwords.');
    for (const account of accounts) console.log(`${account.role}: ${account.email}`);
  } else {
    const credentials = await Promise.all(accounts.map(async (account) => {
      const password = randomBytes(24).toString('base64url');
      return { ...account, password, passwordHash: await hashPassword(password) };
    }));
    await prisma.$transaction(async (db) => {
      if (!rotate) await db.classes.create({
        data: { id: classId, school_id: schoolId, name: 'الصف التجريبي' },
      });
      for (const account of credentials) {
        if (rotate) {
          await db.accounts.update({ where: { id: account.id }, data: { password_hash: account.passwordHash } });
          await db.account_sessions.deleteMany({ where: { user_id: account.id } });
        } else {
          await db.accounts.create({ data: {
            id: account.id, email: account.email, display_name: account.name,
            password_hash: account.passwordHash, email_verified_at: new Date(),
          } });
          await db.school_memberships.create({ data: {
            school_id: schoolId, user_id: account.id, role: account.role,
          } });
          const classMember = account.role === 'teacher' ? db.class_teachers : db.class_students;
          await classMember.create({ data: { school_id: schoolId, class_id: classId, user_id: account.id } });
        }
      }
    });
    console.log(`Production demo credentials for ${school.name}. Save them now; they are shown only once.`);
    for (const account of credentials) console.log(`${account.role}: ${account.email} / ${account.password}`);
  }
} finally {
  await prisma.$disconnect();
}
