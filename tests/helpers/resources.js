import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../../backend/src/app.js';
import { migrate } from '../../backend/src/db/migrate.js';
import { createCourseService } from '../../backend/src/modules/courses/service.js';
import { createLocalStorage } from '../../backend/src/storage/local.js';
import { courseTestPassword, createCourseFixtures } from './courses.js';
import { createTestDatabase } from './database.js';

export const pdf = Buffer.from('%PDF-1.7\nTest document\n%%EOF\n');
export const mp4Header = Buffer.from([0, 0, 0, 16, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 0]);

export async function resourceFixture(options, webMiddleware, clock = () => new Date(), appDeps = {}) {
  const database = await createTestDatabase();
  const directory = await mkdtemp(join(tmpdir(), 'learning-resource-test-'));
  const storage = createLocalStorage(directory);
  const app = createApp({ ...appDeps, prisma: database.prisma, clock, storage, resourceLimits: options });
  if (webMiddleware) app.use(webMiddleware);
  const server = app.listen(0, '127.0.0.1');
  async function close() {
    const serverClosed = new Promise((resolve) => server.close(() => resolve()));
    await app.locals.boardStreams.close();
    // Browser background requests can outlive the page and block server.close().
    server.closeAllConnections();
    await serverClosed;
    await database.close();
    await rm(directory, { recursive: true, force: true });
  }
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing HTTP address');
    const origin = 'http://127.0.0.1:' + address.port;
    await migrate(database.pool);
    const fixture = await createCourseFixtures(database.pool);
    const scope = { schoolId: fixture.school.id, userId: fixture.teacher.id, role: 'teacher' };
    const courses = createCourseService(database.prisma, () => new Date());
    const course = await courses.create(scope, 'Algebra');
    const lessonId = randomUUID();
    const saved = await courses.saveDraft(scope, course.id, {
      title: 'Algebra', revision: course.revision, classIds: [fixture.classroom.id], sections: [{
        id: randomUUID(), title: 'Variables', lessons: [{ id: lessonId, title: 'Introduction', body: 'Solve for x.', resourceIds: [] }],
      }],
    });
    await courses.publishCourse(scope, course.id, saved.revision);
    async function login(email) {
      const response = await fetch(origin + '/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Learning-Request': '1' },
        body: JSON.stringify({ email, password: courseTestPassword }),
      });
      const cookie = response.headers.get('set-cookie')?.split(';')[0];
      if (!cookie) throw new Error('Fixture login failed');
      return cookie;
    }
    const [teacher, student, otherStudent] = await Promise.all(
      [fixture.teacher, fixture.student, fixture.otherStudent].map(({ email }) => login(email)),
    );
    const resourcePath = origin + '/api/resources/' + scope.schoolId;
    function upload(bytes, mime = 'application/pdf', name = 'Lesson.pdf', resourceId) {
      return fetch(resourcePath + '/courses/' + course.id + '/lessons/' + lessonId + (resourceId ? '/' + resourceId : ''), {
        method: 'POST', headers: {
          Cookie: teacher, 'X-Learning-Request': '1', 'Content-Type': mime, 'X-Learning-Filename': encodeURIComponent(name),
        }, body: new Uint8Array(bytes),
      });
    }
    function open(resourceId, cookie, method = 'GET', range, renditionId) {
      const headers = new Headers();
      if (cookie) headers.set('Cookie', cookie);
      if (range) headers.set('Range', range);
      return fetch(resourcePath + '/' + resourceId + (renditionId ? '/renditions/' + renditionId : ''), { headers, method });
    }
    function manifest() {
      return fetch(origin + '/api/courses/' + scope.schoolId + '/' + course.id, { headers: { Cookie: student } });
    }
    return { ...fixture, origin, courseId: course.id, database, close, storage, upload, open, manifest, teacherCookie: teacher, studentCookie: student, otherCookie: otherStudent };
  } catch (error) {
    await close();
    throw error;
  }
}
