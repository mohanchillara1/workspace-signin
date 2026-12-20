import { describe, expect, it } from 'vitest';
import { groupBySubteam, tasksForSubteam } from '@/lib/task-filter';

// Made-up subteams, in the order listSubteams gives them: top-level by name,
// each followed by the ones that are part of it.
const subteams = [
  { id: 'build', name: 'Build', parentId: null },
  { id: 'wiring', name: 'Wiring', parentId: 'build' },
  { id: 'business', name: 'Business', parentId: null },
  { id: 'outreach', name: 'Outreach', parentId: null },
  { id: 'programming', name: 'Programming', parentId: null },
];

// Newest first, as listTasks gives them. A null subteam is a task for people or up for grabs.
const tasks = [
  { title: 't1', subteamId: 'business' },
  { title: 't2', subteamId: null },
  { title: 't3', subteamId: 'wiring' },
  { title: 't4', subteamId: 'build' },
  { title: 't5', subteamId: null },
  { title: 't6', subteamId: 'programming' },
  { title: 't7', subteamId: 'build' },
];

const titles = (list: { title: string }[]) => list.map((t) => t.title);

describe('tasksForSubteam', () => {
  it('keeps a subteam\'s tasks and those of the subteams under it, newest first', () => {
    expect(titles(tasksForSubteam(tasks, 'build', subteams))).toEqual(['t3', 't4', 't7']);
    expect(titles(tasksForSubteam(tasks, 'programming', subteams))).toEqual(['t6']);
  });

  it('a subteam that is part of another keeps only its own tasks', () => {
    expect(titles(tasksForSubteam(tasks, 'wiring', subteams))).toEqual(['t3']);
  });

  it('a subteam with no tasks gives an empty list', () => {
    expect(tasksForSubteam(tasks, 'outreach', subteams)).toEqual([]);
  });

  it('no subteam, or one that is not on the list, keeps every task in order', () => {
    expect(titles(tasksForSubteam(tasks, null, subteams))).toEqual(['t1', 't2', 't3', 't4', 't5', 't6', 't7']);
    expect(titles(tasksForSubteam(tasks, '', subteams))).toEqual(['t1', 't2', 't3', 't4', 't5', 't6', 't7']);
    expect(titles(tasksForSubteam(tasks, 'not-a-subteam', subteams))).toEqual(['t1', 't2', 't3', 't4', 't5', 't6', 't7']);
  });
});

describe('groupBySubteam', () => {
  it('one section per subteam in list order, a subteam under another after it, the rest last, no empty ones', () => {
    const sections = groupBySubteam(tasks, subteams);
    expect(sections.map((s) => [s.subteamId, s.name, titles(s.tasks)])).toEqual([
      ['build', 'Build', ['t4', 't7']],
      ['wiring', 'Wiring', ['t3']],
      ['business', 'Business', ['t1']],
      ['programming', 'Programming', ['t6']],
      [null, null, ['t2', 't5']],
    ]);
  });

  it('every task lands in exactly one section, even one whose subteam is not on the list', () => {
    const withLost = [...tasks, { title: 't8', subteamId: 'gone' }];
    const sections = groupBySubteam(withLost, subteams);
    expect(sections.flatMap((s) => titles(s.tasks)).sort()).toEqual(['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8']);
    expect(titles(sections[sections.length - 1].tasks)).toEqual(['t2', 't5', 't8']);
  });

  it('works on a filtered list and on an empty one', () => {
    const sections = groupBySubteam(tasksForSubteam(tasks, 'build', subteams), subteams);
    expect(sections.map((s) => [s.name, titles(s.tasks)])).toEqual([
      ['Build', ['t4', 't7']],
      ['Wiring', ['t3']],
    ]);
    expect(groupBySubteam([], subteams)).toEqual([]);
  });
});
