import { createPrisma } from '../src/db/prisma.js';
import { emailMatch } from '../src/modules/auth/repository.js';

const schoolId = process.env.PLATFORM_SCHOOL_ID?.toLowerCase();
const schoolName = process.env.SCHOOL_NAME?.trim();
const adminEmail = process.env.SCHOOL_ADMIN_EMAIL?.trim().toLowerCase();
const timezone = process.env.SCHOOL_TIMEZONE || 'Asia/Hebron';

if (!schoolId || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(schoolId)) throw new Error('Set PLATFORM_SCHOOL_ID to a stable UUID.');
if (!schoolName || schoolName.length > 100) throw new Error('Set SCHOOL_NAME (1–100 characters).');
if (!adminEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adminEmail)) throw new Error('Set SCHOOL_ADMIN_EMAIL.');
if (process.env.NODE_ENV === 'production' && adminEmail.endsWith('.demo.test')) throw new Error('Demo accounts cannot administer production.');
try { new Intl.DateTimeFormat('en', { timeZone: timezone }); }
catch { throw new Error('SCHOOL_TIMEZONE is invalid.'); }

const prisma = createPrisma();
try {
  const result = await prisma.$transaction(async (db) => {
    const admin = await db.accounts.findFirst({
      where: { email: emailMatch(adminEmail), email_verified_at: { not: null } },
      select: { id: true },
    });
    if (!admin) throw new Error('Register and verify SCHOOL_ADMIN_EMAIL before bootstrapping.');
    const existing = await db.schools.findUnique({ where: { id: schoolId }, select: { id: true, name: true } });
    const school = existing ?? await db.schools.create({
      data: { id: schoolId, name: schoolName, timezone }, select: { id: true, name: true },
    });
    const membership = await db.school_memberships.findUnique({
      where: { school_id_user_id: { school_id: schoolId, user_id: admin.id } },
      select: { role: true, status: true },
    });
    if (membership && (membership.role !== 'admin' || membership.status !== 'active')) {
      throw new Error('SCHOOL_ADMIN_EMAIL already has a non-admin or suspended membership.');
    }
    if (!membership) await db.school_memberships.create({
      data: { school_id: schoolId, user_id: admin.id, role: 'admin' },
    });
    return school;
  });
  console.log(`School ready: ${result.name} (${result.id}).`);
} finally {
  await prisma.$disconnect();
}
