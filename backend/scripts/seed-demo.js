import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { createPrisma } from '../src/db/prisma.js';
import { hashPassword } from '../src/modules/auth/credentials.js';
import { createCourseService } from '../src/modules/courses/service.js';
import { createAssignmentService } from '../src/modules/assignments/service.js';
import { createQuizService } from '../src/modules/quizzes/service.js';
import { createProgressService } from '../src/modules/progress/service.js';
import { createResourceService } from '../src/modules/resources/service.js';
import { createLocalStorage } from '../src/storage/local.js';
import { processVideoJob } from '../worker/src/resource-jobs.js';
import { createVideoConverter } from '../worker/src/video-converter.js';

const databaseUrl = new URL(process.env.DATABASE_URL || 'postgres://missing');
if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '[::1]'].includes(databaseUrl.hostname)) {
  throw new Error('Demo data is intended for a local development database.');
}
if (process.env.RESOURCE_S3_BUCKET) throw new Error('Use local development resource storage for demo data.');

function demoId(key) {
  const hex = createHash('sha256').update('noor-school-demo:' + key).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
const schoolId = demoId('school');
if (process.env.PLATFORM_SCHOOL_ID && process.env.PLATFORM_SCHOOL_ID.toLowerCase() !== schoolId) {
  throw new Error('Demo seed requires PLATFORM_SCHOOL_ID to match the demo school.');
}
const password = 'NoorDemo2026!';
const clock = () => new Date();
const prisma = createPrisma();
const storage = createLocalStorage(process.env.RESOURCE_LOCAL_DIRECTORY || '.local/resources');
const courses = createCourseService(prisma, clock);
const assignments = createAssignmentService(prisma, clock, storage);
const quizzes = createQuizService(prisma, clock);
const progress = createProgressService(prisma, clock);
const resources = createResourceService(prisma, storage);
const classroomIds = [demoId('class8'), demoId('class9')];
const scope = (key, role = 'teacher') => ({ schoolId, userId: demoId(key), role });
const accounts = [
  ['admin', 'مديرة المدرسة التجريبية', 'admin'],
  ['teacher', 'أحمد النور — معلم الرياضيات', 'teacher'],
  ['science', 'مريم النور — معلمة العلوم', 'teacher'],
  ['student', 'ليان — طالبة تجريبية', 'student'],
  ['student2', 'عمر — طالب تجريبي', 'student'],
  ['student3', 'نور — طالبة تجريبية', 'student'],
  ['student4', 'سليم — طالب تجريبي', 'student'],
  ['student5', 'سارة — طالبة تجريبية', 'student'],
  ['student6', 'آدم — طالب تجريبي', 'student'],
  ['applicant', 'رنا — طلب انضمام تجريبي', null],
  ['applicant2', 'كريم — طلب انضمام تجريبي', null],
];

async function seedRoster() {
  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (db) => {
    await db.schools.upsert({ where: { id: schoolId }, update: {},
      create: { id: schoolId, name: 'مدرسة النور التجريبية', timezone: 'Asia/Hebron' } });
    for (const [index, id] of classroomIds.entries()) await db.classes.upsert({ where: { id }, update: {},
      create: { id, school_id: schoolId, name: index ? 'الصف التاسع — ب' : 'الصف الثامن — أ' } });
    for (const [key, name, role] of accounts) {
      const userId = demoId(key);
      await db.accounts.upsert({ where: { id: userId }, update: {}, create: {
        id: userId, email: `${key}@noor.demo.test`, display_name: name,
        password_hash: passwordHash, email_verified_at: clock(),
      } });
      if (!role) {
        await db.school_access_requests.upsert({ where: { school_id_user_id: { school_id: schoolId, user_id: userId } },
          create: { school_id: schoolId, user_id: userId }, update: {} });
        continue;
      }
      await db.school_memberships.upsert({ where: { school_id_user_id: { school_id: schoolId, user_id: userId } },
        create: { school_id: schoolId, user_id: userId, role }, update: {} });
      const classIds = role === 'teacher' ? classroomIds : role === 'student'
        ? [classroomIds[key === 'student5' || key === 'student6' ? 1 : 0]] : [];
      for (const classId of classIds) {
        const where = { school_id: schoolId, class_id: classId, user_id: userId };
        const model = role === 'teacher' ? db.class_teachers : db.class_students;
        await model.upsert({ where: { school_id_class_id_user_id: where }, create: where, update: {} });
      }
    }
  });
}

const subjects = [
  { key: 'math', teacher: 'teacher', title: 'الرياضيات — رحلة في الجبر', unit: 'الوحدة الأولى: الأعداد والمعادلات',
    lessons: [
      ['التعرف على المتغيرات', 'المتغير رمز يمثل عددًا مجهولًا. في المعادلة س + ٣ = ٧، نطرح ٣ من الطرفين فنجد أن س = ٤. جرّب حل: س + ٥ = ١٢.'],
      ['حل المعادلات خطوة بخطوة', 'لحل ٢س = ١٠ نقسم الطرفين على ٢، فيكون س = ٥. حافظ على توازن المعادلة بتنفيذ العملية نفسها على الطرفين.'],
      ['تطبيقات من الحياة اليومية', 'ثمن ثلاثة دفاتر متساوية ١٥ شيكلًا. نمثل ثمن الدفتر بالمتغير س: ٣س = ١٥. اشرح كيف تجد ثمن الدفتر الواحد.'],
    ] },
  { key: 'science-course', teacher: 'science', title: 'العلوم — استكشاف العالم من حولنا', unit: 'الوحدة الأولى: المادة والطاقة',
    lessons: [
      ['حالات المادة', 'للمادة حالات منها الصلبة والسائلة والغازية. قارن بين مكعب ثلج وكوب ماء وبخار الماء من حيث الشكل والحجم.'],
      ['دورة الماء في الطبيعة', 'تسخن الشمس الماء فيتبخر، ثم يتكاثف بخار الماء مكوّنًا السحب. يعود الماء إلى الأرض على شكل هطول. ارسم مسار الدورة.'],
      ['مصادر الطاقة المتجددة', 'نستفيد من الشمس والرياح في إنتاج الطاقة. اذكر مثالًا لاستخدام الطاقة الشمسية في منزلك أو مدرستك.'],
    ] },
  { key: 'arabic', teacher: 'teacher', title: 'اللغة العربية — قراءة وتعبير', unit: 'الوحدة الأولى: لغتنا الجميلة',
    lessons: [
      ['الجملة الاسمية', 'تبدأ الجملة الاسمية باسم، وتتكون غالبًا من مبتدأ وخبر. مثال: العلمُ نورٌ. اكتب ثلاث جمل اسمية من إنشائك.'],
      ['التعبير عن يوم دراسي', 'اكتب فقرة قصيرة تصف فيها يومًا تعلمت فيه شيئًا جديدًا. ابدأ بمقدمة، ثم رتب الأحداث، واختم بما استفدته.'],
    ] },
];

async function ensureCourse(subject) {
  const teacher = scope(subject.teacher);
  let row = await prisma.courses.findUnique({ where: { id: demoId(subject.key) } });
  if (!row) {
    // Stable identifiers make reruns preserve edits and avoid duplicate demo rows.
    row = await prisma.courses.create({ data: { id: demoId(subject.key), school_id: schoolId,
      teacher_id: teacher.userId, draft_title: subject.title } });
    const sections = [{ id: demoId(subject.key + '-section'), title: subject.unit,
      lessons: subject.lessons.map(([title, body], index) => ({ id: demoId(subject.key + '-lesson-' + index), title, body, resourceIds: [] })) }];
    const draft = await courses.saveDraft(teacher, row.id, { title: subject.title, revision: row.revision,
      classIds: classroomIds, sections });
    await courses.publishCourse(teacher, row.id, draft.revision);
  }
  return { teacher, courseId: row.id, lessonId: demoId(subject.key + '-lesson-0') };
}

async function ensureActivities(subject, context) {
  const { teacher, courseId } = context;
  const target = { courseId };
  let assignment = await prisma.assignments.findFirst({ where: { course_id: courseId } });
  if (!assignment) assignment = await assignments.create(teacher, target, {
    title: subject.key === 'math' ? 'تدريب: حل المعادلات البسيطة' : 'نشاط الوحدة الأولى',
    instructions: 'راجع الدروس، ثم اكتب ملخصًا لما تعلمته مع مثال من إنشائك. يمكنك إرفاق صورة أو ملف يوضح عملك.',
    max_points: 20, due_at: new Date(Date.now() + 14 * 86400000), allow_text: true, allow_files: true,
  });
  const assignmentTarget = { courseId, assignmentId: assignment.id };
  for (const [index, key] of ['student', 'student2', 'student3'].entries()) {
    const student = scope(key, 'student');
    if (await prisma.assignment_submissions.count({ where: { assignment_id: assignment.id, user_id: student.userId } })) continue;
    const submission = await assignments.submitAssignment(student, assignmentTarget,
      { text: `إجابة تجريبية: راجعت ${subject.title} وطبقت الأمثلة. الحل النموذجي للمعادلة س + ٣ = ٧ هو س = ٤.`, attachmentIds: [] }, demoId(subject.key + '-submission-' + key));
    if (index < 2) await assignments.gradeSubmission(teacher, assignmentTarget, submission.id,
      { points: index ? 15 : 18, feedback: index ? 'عمل جيد، راجع ترتيب خطوات الحل.' : 'أحسنت! إجابة واضحة ومنظمة.' });
  }
  const draftStudent = scope('student4', 'student');
  if (!await prisma.assignment_drafts.count({ where: { assignment_id: assignment.id, user_id: draftStudent.userId } })) {
    await assignments.draft(draftStudent, assignmentTarget, { text: 'مسودة تجريبية لم تكتمل بعد…', attachmentIds: [] });
  }
  let quiz = await prisma.quizzes.findFirst({ where: { course_id: courseId } });
  if (!quiz) quiz = await quizzes.create(teacher, target, { title: 'اختبر فهمك — الوحدة الأولى',
    opens_at: null, closes_at: null, time_limit_minutes: 15, attempt_limit: 3,
    questions: [
      { id: demoId(subject.key + '-q1'), type: 'boolean', prompt: 'يمكن تحسين الفهم بالمراجعة والتطبيق.', points: 5, options: [], correct: true },
      { id: demoId(subject.key + '-q2'), type: 'written', prompt: 'اكتب فكرة تعلمتها من هذه الوحدة مع مثال.', points: 5, options: [], correct: null },
    ] });
  const student = scope('student', 'student');
  if (!await prisma.quiz_attempts.count({ where: { quiz_id: quiz.id, user_id: student.userId } })) {
    const attempt = await quizzes.startAttempt(student, { courseId, quizId: quiz.id }, demoId(subject.key + '-attempt'));
    const attemptTarget = { courseId, quizId: quiz.id, attemptId: attempt.id };
    await quizzes.saveAnswer(student, attemptTarget, { questionId: quiz.questions[0].id, answer: true });
    await quizzes.saveAnswer(student, attemptTarget, { questionId: quiz.questions[1].id, answer: 'تعلمت أن التطبيق والمراجعة يساعدان على تثبيت المعلومات.' });
    await quizzes.finishAttempt(student, attemptTarget);
    await quizzes.grade(teacher, attemptTarget, { questionId: quiz.questions[1].id, points: 4 });
  }
  for (const [index, key] of ['student', 'student2', 'student3'].entries()) {
    for (let lesson = 0; lesson <= index && lesson < subject.lessons.length; lesson++) {
      await progress.markLessonComplete(scope(key, 'student'), courseId, demoId(subject.key + '-lesson-' + lesson), demoId(subject.key + '-complete-' + key + lesson));
    }
  }
}

async function ensureMedia(context) {
  const { teacher, courseId, lessonId } = context;
  if (await prisma.lesson_resources.count({ where: { course_id: courseId } })) return;
  const ffmpeg = process.env.FFMPEG_PATH || resolve('.local/video-tools/ffmpeg/package/ffmpeg.exe');
  const ffprobe = process.env.FFPROBE_PATH || resolve('.local/video-tools/ffprobe-4/package/ffprobe.exe');
  try {
    await access(ffmpeg);
    await access(ffprobe);
  } catch {
    console.warn('Demo media skipped: FFmpeg and FFprobe are not available. Accounts and lessons remain usable.');
    return;
  }
  const directory = resolve('.local/demo-assets');
  await mkdir(directory, { recursive: true });
  const video = resolve(directory, 'demo-lesson.mp4');
  const image = resolve(directory, 'demo-material.png');
  const run = promisify(execFile);
  await run(ffmpeg, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24',
    '-t', '10', '-c:v', 'libx264', '-threads', '1', '-preset', 'ultrafast', '-crf', '28', '-pix_fmt', 'yuv420p', video], { windowsHide: true, timeout: 30000 });
  await run(ffmpeg, ['-y', '-v', 'error', '-i', video, '-frames:v', '1', '-threads', '1', image], { windowsHide: true, timeout: 30000 });
  for (const [path, mime, name] of [[video, 'video/mp4', 'فيديو تجريبي للتشغيل والتنزيل.mp4'], [image, 'image/png', 'صورة تجريبية لمادة الدرس.png']]) {
    const bytes = await readFile(path);
    await resources.upload(teacher, { courseId, lessonId }, { name, mime, length: bytes.length, stream: Readable.from([bytes]) });
  }
  // The normal worker may already hold the new job; process only a bounded batch.
  for (let count = 0; count < 3; count++) {
    if (!await processVideoJob({ prisma, storage, convert: createVideoConverter(ffmpeg, ffprobe) })) break;
  }
}

try {
  await seedRoster();
  for (const subject of subjects) {
    const context = await ensureCourse(subject);
    await ensureActivities(subject, context);
    await ensureMedia(context);
  }
  console.log(JSON.stringify({ schoolId, school: 'مدرسة النور التجريبية', accounts: accounts.map(([key, name, role]) => ({
    email: `${key}@noor.demo.test`, name, role: role || 'pending',
  })), password, courses: subjects.map(({ key, title }) => ({ id: demoId(key), title })) }, null, 2));
} finally {
  await prisma.$disconnect();
}
