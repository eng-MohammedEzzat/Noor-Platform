import { chromium } from '@playwright/test';
import express from 'express';
import { RoomServiceClient } from 'livekit-server-sdk';
import { join, resolve } from 'node:path';
import { resourceFixture } from '../helpers/resources.js';
import { courseTestPassword } from '../helpers/courses.js';
import { createMeetingProvider } from '../../backend/src/modules/meetings/provider.js';

const web = express.Router();
web.use(express.static(resolve('frontend/dist')));
web.use((_request, response) => response.sendFile(join(resolve('frontend/dist'), 'index.html')));
let fixture, browser, meetingId;
const cloud = new RoomServiceClient('https://' + new URL(process.env.LIVEKIT_URL).host, process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
async function login(page, account) {
  await page.goto(fixture.origin + '/login');
  await page.getByLabel('Email address').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(courseTestPassword);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'Your account' }).waitFor();
}
try {
  fixture = await resourceFixture(undefined, web, undefined, { meetingProvider: createMeetingProvider() });
  browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const teacherContext = await browser.newContext({ permissions: ['camera', 'microphone'] });
  const studentContext = await browser.newContext({ permissions: ['camera', 'microphone'] });
  const teacher = await teacherContext.newPage();
  const student = await studentContext.newPage();
  for (const page of [teacher, student]) page.on('console', message => { if (message.type() === 'error') console.log('Browser error:', message.text().slice(0, 150)); });
  await login(teacher, fixture.teacher);
  await teacher.goto(fixture.origin + '/schools/' + fixture.school.id + '/meetings');
  await teacher.getByLabel('Meeting title', { exact: true }).fill('Live media smoke');
  await teacher.getByLabel('Starts at (your device time)').fill(new Date(Date.now() + 86_400_000).toISOString().slice(0, 16));
  await teacher.getByRole('button', { name: 'Schedule meeting', exact: true }).click();
  await teacher.getByRole('link', { name: 'Live media smoke', exact: true }).click();
  meetingId = teacher.url().split('/').at(-1);
  await teacher.getByRole('button', { name: 'Start meeting', exact: true }).click();
  await teacher.getByRole('button', { name: 'Join audio only', exact: true }).click();
  await teacher.getByText('Meeting connected', { exact: true }).waitFor({ timeout: 30000 });
  console.log('Teacher connected to LiveKit Cloud');
  await login(student, fixture.student);
  await student.goto(teacher.url());
  await student.getByRole('button', { name: 'Request to join', exact: true }).click();
  await teacher.getByRole('button', { name: 'Admit Student', exact: true }).click();
  await student.getByRole('button', { name: 'Join audio only', exact: true }).click();
  await student.getByText('Meeting connected', { exact: true }).waitFor({ timeout: 30000 });
  await student.locator('audio').first().waitFor({ state: 'attached', timeout: 15000 });
  const remoteAudio = await student.locator('audio').first().evaluate(element => element.srcObject?.getAudioTracks().some(track => track.readyState === 'live'));
  if (!remoteAudio) throw new Error('Student did not receive a live audio track');
  console.log('Student connected and received a live remote audio track');
  await student.getByRole('button', { name: 'Leave meeting', exact: true }).click();
  await teacher.getByRole('button', { name: 'Leave meeting', exact: true }).click();
} finally {
  await browser?.close();
  if (meetingId) { try { await cloud.deleteRoom('class-' + meetingId); console.log('Cloud room deleted'); } catch (error) { console.error('Cloud cleanup:', error.message.slice(0, 120)); } }
  await fixture?.close();
}
