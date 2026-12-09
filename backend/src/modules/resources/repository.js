export function containsLesson(sections, lessonId) {
  return sections.some(({ lessons }) => lessons.some(({ id }) => id === lessonId));
}

export async function refreshCourseVersion(client, schoolId, courseId, lessonId) {
  const where = { school_id: schoolId, id: courseId, archived_at: null };
  const course = await client.courses.findFirst({ where, select: { published_sections: true } });
  if (course?.published_sections && containsLesson(course.published_sections, lessonId)) {
    await client.courses.updateMany({ where, data: { version: { increment: 1 } } });
  }
}

const renditionFields = { id: true, bytes: true, width: true, height: true };
const versionFields = { version: true, name: true, mime: true, bytes: true, status: true };
const newestFirst = { version: 'desc' };

async function lessonFiles(db, access, lessonIds, readyOnly) {
  return db.lesson_resources.findMany({
    where: { school_id: access.schoolId, course_id: access.courseId, lesson_id: { in: lessonIds } },
    orderBy: { id: 'asc' },
    select: {
      id: true, lesson_id: true,
      resource_versions: {
        where: readyOnly ? { status: 'ready' } : undefined,
        orderBy: newestFirst, take: 1,
        select: { ...versionFields, video_renditions: { select: renditionFields } },
      },
    },
  });
}

function resourceDto(id, { video_renditions, ...version }) {
  return { id, ...version, renditions: video_renditions ? [video_renditions].flat() : [] };
}

export async function readCourseResources(db, access, sections) {
  const lessons = sections.flatMap(({ lessons }) => lessons.map(({ id }) => id));
  if (!lessons.length) return { sections, resources: [] };
  const rows = await lessonFiles(db, access, lessons, true);
  const resources = [];
  const resourceIds = new Map();
  for (const { id, lesson_id, resource_versions: [version] } of rows) {
    if (!version) continue;
    const ids = resourceIds.get(lesson_id) ?? [];
    ids.push(id);
    resourceIds.set(lesson_id, ids);
    resources.push(resourceDto(id, version));
  }
  return {
    sections: sections.map((section) => ({
      ...section, lessons: section.lessons.map((lesson) => ({ ...lesson, resourceIds: resourceIds.get(lesson.id) ?? [] })),
    })),
    resources,
  };
}

export async function listManagedResources(db, access, lessonId) {
  const rows = await lessonFiles(db, access, [lessonId], false);
  const latestReady = await db.resource_versions.groupBy({
    by: ['resource_id'],
    where: { resource_id: { in: rows.map(({ id }) => id) }, status: 'ready' },
    _max: { version: true },
  });
  const ready = new Map(latestReady.map(({ resource_id, _max }) => [resource_id, _max.version]));
  return rows.flatMap(({ id, resource_versions: [version] }) =>
    version ? [{ ...resourceDto(id, version), readyVersion: ready.get(id) ?? null }] : []);
}

export async function readyFile(db, resourceId, renditionId) {
  const rendition = renditionId
    ? await db.video_renditions.findFirst({ where: { id: renditionId, resource_id: resourceId } })
    : null;
  if (renditionId && !rendition) return null;
  const version = await db.resource_versions.findFirst({
    where: { resource_id: resourceId, status: 'ready', version: rendition?.version },
    orderBy: newestFirst,
  });
  if (!version || !rendition) return version;
  return { ...version, bytes: rendition.bytes, storage_key: rendition.storage_key, mime: 'video/mp4' };
}
