// The leads' Tasks screen narrowed to a subteam, and grouped by subteam. The people and subteams here are made up.
import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { copy } from '@/lib/copy';
import { tasks } from '@/lib/db/schema';
import { addMember, addSubteam } from '@/lib/members';
import { createTask, publishTask, type TaskInput } from '@/lib/tasks';
import { captainId, closeDb, db, logIn, watchConsole } from './helpers';

test.afterAll(closeDb);

// Its own address, so the page loads of the files before this one do not count against it.
test.use({ extraHTTPHeaders: { 'x-forwarded-for': '10.20.40.22' } });

const t = copy.tasks;
// Subteam names no other browser test uses, so only this file's tasks are for them.
const PARENT = 'Filter Test Build';
const CHILD = 'Filter Test Wiring';
const OTHER = 'Filter Test Business';
const ids: Record<string, string> = {};

test.beforeAll(async () => {
  const actor = await captainId();
  ids.parent = (await addSubteam(db(), PARENT)).id;
  ids.child = (await addSubteam(db(), CHILD, ids.parent)).id;
  ids.other = (await addSubteam(db(), OTHER)).id;
  // After a failed test the worker starts again and runs this again: make the tasks once.
  if ((await db().select().from(tasks).where(eq(tasks.title, 'Filter task build one'))).length) return;
  const person = await addMember(db(), { firstName: 'Filter', lastName: 'Person A' }, actor);
  const make = async (input: TaskInput) => publishTask(db(), (await createTask(db(), input, actor)).id, actor);
  // Oldest first, so the list (newest first) reads them bottom to top.
  await make({ title: 'Filter task build one', audience: 'subteam', subteamId: ids.parent });
  await make({ title: 'Filter task wiring', audience: 'subteam', subteamId: ids.child });
  await make({ title: 'Filter task business', audience: 'subteam', subteamId: ids.other });
  await make({ title: 'Filter task for a person', audience: 'person', memberIds: [person.id] });
  await make({ title: 'Filter task up for grabs', audience: 'pool' });
  await make({ title: 'Filter task build two', audience: 'subteam', subteamId: ids.parent });
});

const titlesIn = (scope: import('@playwright/test').Locator) => scope.locator('li h2, li h3').allInnerTexts();

test('a lead narrows the list to one subteam and its subteams, then goes back to all', async ({ page }) => {
  const errors = watchConsole(page);
  await logIn(page);
  await page.goto('/dashboard/tasks');
  const allCount = await page.locator('main li').count();

  await page.getByLabel(t.filterSubteam, { exact: true }).selectOption(ids.parent);
  await page.getByRole('button', { name: t.filterGo, exact: true }).click();
  await page.waitForURL(`**subteam=${ids.parent}**`);

  // Only the parent's two tasks and its child's one, newest first.
  expect(await titlesIn(page.locator('main'))).toEqual(['Filter task build two', 'Filter task wiring', 'Filter task build one']);
  await expect(page.getByTestId('task-filter-count')).toHaveText(t.filterShowing(3, allCount));

  // The child alone has its own task only.
  await page.getByLabel(t.filterSubteam, { exact: true }).selectOption(ids.child);
  await page.getByRole('button', { name: t.filterGo, exact: true }).click();
  await page.waitForURL(`**subteam=${ids.child}**`);
  expect(await titlesIn(page.locator('main'))).toEqual(['Filter task wiring']);

  // Show all brings the whole list back.
  await page.getByRole('link', { name: t.filterShowAll, exact: true }).click();
  await page.waitForURL((url) => !url.search.includes('subteam='));
  await expect(page.locator('main li')).toHaveCount(allCount);
  await expect(page.getByTestId('task-filter-count')).toHaveCount(0);
  // The dropdowns say what the address says, so the next Go does not bring the old subteam back.
  await expect(page.getByLabel(t.filterSubteam, { exact: true })).toHaveValue('');
  await page.getByLabel(t.groupLabel, { exact: true }).selectOption('subteam');
  await page.getByRole('button', { name: t.filterGo, exact: true }).click();
  await page.waitForURL('**group=subteam**');
  expect(new URL(page.url()).searchParams.get('subteam') ?? '').toBe('');
  await expect(page.getByTestId('task-filter-count')).toHaveCount(0);

  // From the grouped view, Show all keeps the grouping and clears the subteam.
  await page.goto(`/dashboard/tasks?subteam=${ids.parent}&group=subteam`);
  await page.getByRole('link', { name: t.filterShowAll, exact: true }).click();
  await page.waitForURL((url) => url.search === '?group=subteam');
  await expect(page.getByLabel(t.filterSubteam, { exact: true })).toHaveValue('');
  await expect(page.getByLabel(t.groupLabel, { exact: true })).toHaveValue('subteam');

  // The menu's Tasks link clears both.
  await page.goto(`/dashboard/tasks?subteam=${ids.parent}&group=subteam`);
  await page.getByRole('link', { name: copy.nav.tasks, exact: true }).click();
  await page.waitForURL((url) => url.pathname === '/dashboard/tasks' && url.search === '');
  await expect(page.getByLabel(t.filterSubteam, { exact: true })).toHaveValue('');
  await expect(page.getByLabel(t.groupLabel, { exact: true })).toHaveValue('');

  expect(errors).toEqual([]);
});

test('a lead groups the list by subteam: each task under its own subteam, the rest last', async ({ page }) => {
  const errors = watchConsole(page);
  await logIn(page);
  await page.goto('/dashboard/tasks');
  await page.getByLabel(t.groupLabel, { exact: true }).selectOption('subteam');
  await page.getByRole('button', { name: t.filterGo, exact: true }).click();
  await page.waitForURL('**group=subteam**');

  const groups = page.getByTestId('task-group');
  const names = await groups.evaluateAll((els) => els.map((el) => el.getAttribute('data-group')));
  // The child follows its parent; the section for people and up for grabs is last.
  expect(names.indexOf(CHILD)).toBe(names.indexOf(PARENT) + 1);
  expect(names[names.length - 1]).toBe('');
  expect(new Set(names).size).toBe(names.length);

  const group = (name: string) => page.locator(`[data-testid="task-group"][data-group="${name}"]`);
  expect(await titlesIn(group(PARENT))).toEqual(['Filter task build two', 'Filter task build one']);
  await expect(group(PARENT).getByTestId('task-group-count')).toHaveText('2');
  await expect(group(CHILD)).toContainText(copy.members.subteamPartOf(PARENT));
  expect(await titlesIn(group(CHILD))).toEqual(['Filter task wiring']);
  expect(await titlesIn(group(OTHER))).toEqual(['Filter task business']);
  const rest = await titlesIn(group(''));
  expect(rest).toContain('Filter task for a person');
  expect(rest).toContain('Filter task up for grabs');
  await expect(group('').getByRole('heading', { name: t.groupNoSubteam })).toBeVisible();

  // Every task on the plain list is in exactly one section.
  await page.goto('/dashboard/tasks');
  const plain = (await titlesIn(page.locator('main'))).sort();
  await page.goto('/dashboard/tasks?group=subteam');
  expect((await titlesIn(page.locator('main'))).sort()).toEqual(plain);

  // Both at once: the parent's tasks, grouped.
  await page.goto(`/dashboard/tasks?subteam=${ids.parent}&group=subteam`);
  expect(await groups.evaluateAll((els) => els.map((el) => el.getAttribute('data-group')))).toEqual([PARENT, CHILD]);

  expect(errors).toEqual([]);
});

test('a stale subteam in the address shows every task; a subteam with none says so; the page is for leads only', async ({ page }) => {
  const errors = watchConsole(page);
  await logIn(page);
  await page.goto('/dashboard/tasks');
  const allCount = await page.locator('main li').count();

  await page.goto('/dashboard/tasks?subteam=00000000-0000-0000-0000-000000000000&group=nonsense');
  await expect(page.locator('main li')).toHaveCount(allCount);
  await expect(page.getByTestId('task-filter-count')).toHaveCount(0);
  await expect(page.getByTestId('task-group')).toHaveCount(0);

  const empty = await addSubteam(db(), 'Filter Test Empty');
  await page.goto(`/dashboard/tasks?subteam=${empty.id}`);
  await expect(page.getByText(t.filterNone('Filter Test Empty'))).toBeVisible();
  await expect(page.locator('main li')).toHaveCount(0);
  expect(errors).toEqual([]);

  // Signed out, the same address goes to the leads' login.
  await page.context().clearCookies();
  await page.goto(`/dashboard/tasks?subteam=${ids.parent}&group=subteam`);
  await page.waitForURL('**/admin**');
  await expect(page.getByText('Filter task build one')).toHaveCount(0);
});

test('on a phone, a subteam with the longest name allowed does not push the page sideways', async ({ page }) => {
  // 60 characters, the most a subteam name may have.
  const name = 'Filter Test Vision and Pose Estimation for the Swerve Robots';
  expect(name).toHaveLength(60);
  const actor = await captainId();
  const team = await addSubteam(db(), name, ids.other);
  await publishTask(db(), (await createTask(db(), { title: 'Filter task long name', audience: 'subteam', subteamId: team.id }, actor)).id, actor);

  await page.setViewportSize({ width: 390, height: 900 });
  await logIn(page);
  for (const path of ['/dashboard/tasks', `/dashboard/tasks?subteam=${team.id}&group=subteam`, '/dashboard/tasks?group=subteam']) {
    await page.goto(path);
    const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(scroll, path).toBeLessThanOrEqual(client);
  }
});
