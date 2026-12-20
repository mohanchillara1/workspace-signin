// The leads' Tasks screen, narrowed to a subteam or grouped by subteam.
// Only a task written for a subteam has one; tasks for people and up for
// grabs have none.

/** A subteam and the one it is part of, if any. */
type SubteamLink = { id: string; name: string; parentId: string | null };
type HasSubteam = { subteamId: string | null };

/** One heading on the grouped screen. A null subteam holds tasks for people and up for grabs. */
export type TaskSection<T> = { subteamId: string | null; name: string | null; tasks: T[] };

/**
 * The tasks for one subteam and for the subteams that are part of it, in the
 * order given. No subteam, or one that is not on the list, keeps every task.
 */
export function tasksForSubteam<T extends HasSubteam>(tasks: T[], subteamId: string | null | undefined, subteams: SubteamLink[]): T[] {
  if (!subteamId || !subteams.some((s) => s.id === subteamId)) return tasks;
  const ids = new Set([subteamId, ...subteams.filter((s) => s.parentId === subteamId).map((s) => s.id)]);
  return tasks.filter((t) => t.subteamId !== null && ids.has(t.subteamId));
}

/**
 * One section per subteam that has a task, in the order of `subteams` (as
 * listSubteams gives them: each one followed by the ones under it), then one
 * for everything else. Order inside a section is kept.
 */
export function groupBySubteam<T extends HasSubteam>(tasks: T[], subteams: SubteamLink[]): TaskSection<T>[] {
  const known = new Set(subteams.map((s) => s.id));
  const sections: TaskSection<T>[] = subteams.map((s) => ({
    subteamId: s.id,
    name: s.name,
    tasks: tasks.filter((t) => t.subteamId === s.id),
  }));
  sections.push({ subteamId: null, name: null, tasks: tasks.filter((t) => t.subteamId === null || !known.has(t.subteamId)) });
  return sections.filter((s) => s.tasks.length > 0);
}
