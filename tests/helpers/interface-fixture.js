// Fictional data for UI coverage; never connects to a real school or live meeting.
export const uiIds = {
  school: 'b42d6c4b-6aae-47b6-ad1a-d72ae5819f1d',
  course: '00000000-0000-4000-8000-000000000001',
  activity: '00000000-0000-4000-8000-000000000002',
  attempt: '00000000-0000-4000-8000-000000000003',
  board: '00000000-0000-4000-8000-000000000004',
};
const asOf = '2026-12-12T10:00:00Z';
export const uiCoursePath = '/schools/' + uiIds.school + '/courses/' + uiIds.course;

export async function installInterfaceFixture(page, role = 'student') {
  const profile = { userId: 'ui-fixture-' + role, displayName: 'ليان Smith', email: 'learner@example.test' };
  const school = { id: uiIds.school, name: 'مدرسة نور — Noor Learning', role, status: 'active' };
  const course = {
    id: uiIds.course, schoolId: uiIds.school, title: 'الرياضيات — Algebra foundations', status: 'published', version: 1,
    revision: 1, classIds: ['class-8'], resources: [], sections: [{ id: 'section-1', title: 'المعادلات — Equations', lessons: [
      { id: 'lesson-1', title: 'فهم المتغيرات — Understanding variables', body: 'المتغيّر رمز لقيمة غير معروفة. اقرأ المثال، ثم أكمل التدريب.\nA variable represents an unknown value. Read the example, then complete the practice.', resourceIds: [] },
      { id: 'lesson-2', title: 'تطبيقات عملية — Practice', body: 'Solve x + 5 = 12.', resourceIds: [] },
    ] }],
  };
  const assignment = { id: uiIds.activity, title: 'تدريب المعادلات — Practice', instructions: 'اقرأ الأسئلة ثم وضّح خطوات الحل.\nShow each step of your solution.', maxPoints: 10, dueAt: '2026-12-18T12:00:00Z', closed: false, allowText: true, allowFiles: false, allowBoard: false };
  const question = { id: 'question-1', key: 'question-1', type: 'single', prompt: 'What is 2 + 3?', points: 5, options: [{ id: 'option-1', text: '5' }, { id: 'option-2', text: '6' }], correct: ['option-1'], answer: null, awardedPoints: null };
  const quiz = { id: uiIds.activity, title: 'اختبار قصير — Knowledge check', attemptLimit: 2, timeLimitMinutes: 10, opensAt: null, closesAt: null, questions: [question] };
  const attempt = { id: uiIds.attempt, number: 1, status: 'active', serverNow: new Date().toISOString(), deadline: new Date(Date.now() + 600000).toISOString(), questions: [question] };
  const summary = { role, title: course.title, completedLessonIds: ['lesson-1'], completedLessons: 1, availableLessons: 2, completionPercentage: 50, earnedPoints: 8, possiblePoints: 10, gradePercentage: 80, pendingActivities: 1, version: 1, asOf, activities: [{ id: uiIds.activity, type: 'assignment', title: assignment.title, state: 'graded', points: 8, maxPoints: 10 }] };
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/', '');
    const base = uiIds.school + '/' + uiIds.course;
    let data;
    if (path === 'auth/me') data = profile;
    else if (path === 'schools/directory') data = [school];
    else if (path === 'schools/me') data = { memberships: [school], requests: [] };
    else if (path.endsWith('/classes')) data = [{ id: 'class-8', name: 'الصف الثامن — Grade 8' }];
    else if (path.endsWith('/members')) data = [];
    else if (path.endsWith('/requests')) data = [];
    else if (path === 'courses/' + uiIds.school) data = [course];
    else if (path === 'courses/' + base || path === 'courses/' + base + '/draft') data = course;
    else if (path.startsWith('resources/')) data = [];
    else if (path === 'assignments/' + base) data = { role, timezone: 'Asia/Hebron', assignments: [assignment] };
    else if (path === 'assignments/' + base + '/' + uiIds.activity) data = { role, assignment, timezone: 'Asia/Hebron', submissions: [], draft: null, canSubmit: true };
    else if (path === 'quizzes/' + base) data = { role, timezone: 'Asia/Hebron', quizzes: [quiz] };
    else if (path === 'quizzes/' + base + '/' + uiIds.activity) data = { role, timezone: 'Asia/Hebron', quiz, editable: true, canStart: true, attempts: [] };
    else if (path.includes('/attempts/')) data = attempt;
    else if (path.startsWith('progress/')) data = role === 'teacher' ? { ...summary, students: [{ ...summary, studentId: profile.userId, studentName: profile.displayName }] } : summary;
    else if (path === 'boards/' + uiIds.school) data = { boards: [] };
    else if (path === 'boards/' + uiIds.school + '/' + uiIds.board) data = { id: uiIds.board, revision: 0, elements: [] };
    else if (path === 'shared-boards/' + uiIds.school) data = [];
    else if (path === 'meetings/' + uiIds.school) data = [{ id: uiIds.activity, title: 'حصة الرياضيات — Live lesson', startsAt: asOf, status: 'scheduled' }];
    else if (path.startsWith('meetings/')) data = { id: uiIds.activity, title: 'حصة الرياضيات — Live lesson', startsAt: asOf, status: 'started', capacity: 25, canHost: role === 'teacher', admission: 'admitted', participants: [] };
    else return route.fulfill({ status: 404, json: { messageKey: 'notFound' } });
    return route.fulfill({ json: data });
  });
}
