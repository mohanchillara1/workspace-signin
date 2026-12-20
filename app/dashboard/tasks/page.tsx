import Link from 'next/link';
import { requireLead } from '@/lib/auth/session';
import { copy } from '@/lib/copy';
import { chicagoDay, dayLabel } from '@/lib/day';
import { getDb } from '@/lib/db/client';
import { listSubteams } from '@/lib/members';
import { groupBySubteam, tasksForSubteam } from '@/lib/task-filter';
import { listTasks, membersWithNothing, type TaskListRow } from '@/lib/tasks';

export const dynamic = 'force-dynamic';

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ note?: string; subteam?: string; group?: string }>;
}) {
  await requireLead();
  const { note, subteam: subteamId, group } = await searchParams;
  const db = getDb();
  const today = chicagoDay(new Date());
  const [all, nothing, subteams] = await Promise.all([listTasks(db), membersWithNothing(db, today), listSubteams(db)]);
  // A subteam that is not on the list (an old link) shows every task.
  const subteam = subteams.find((s) => s.id === subteamId) ?? null;
  const tasks = tasksForSubteam(all, subteam?.id, subteams);
  const grouped = group === 'subteam';
  const t = copy.tasks;

  const row = (task: TaskListRow, Heading: 'h2' | 'h3') => (
    <li key={task.id} className={`rounded-xl border-2 p-4 ${task.state === 'published' ? 'border-paper/40 bg-deep' : 'border-paper/15 bg-deep/60 text-paper/70'}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <Heading className="font-sans text-xl font-bold tracking-normal">{task.title}</Heading>
          <p className="mt-1 text-sm text-paper/70">
            {task.audience === 'pool' ? t.forPool : task.audience === 'subteam' ? t.forSubteam(task.subteamName ?? '') : t.forPeople(task.people.join(', '))}
            {task.dueDay && <span className="ml-3">{copy.kiosk.dueOn(dayLabel(task.dueDay))}</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip">{task.state === 'draft' ? t.stateDraft : task.state === 'published' ? t.statePublished : t.stateClosed}</span>
          {task.standing && <span className="chip !bg-arcade-fuel">{t.standing}</span>}
          {task.state === 'published' && task.open > 0 && task.dueDay !== null && task.dueDay < today && (
            <span className="chip !border-arcade-bumper !bg-arcade-bumper !text-paper">{t.overdue}</span>
          )}
          {task.state !== 'draft' && (
            <span className="text-sm text-paper/70">
              {t.openCount(task.open)}, {task.waiting > 0 && `${t.waitingCount(task.waiting)}, `}
              {t.doneCount(task.done)}
            </span>
          )}
          <Link href={`/dashboard/tasks/${task.id}`} className="btn-small">{t.edit}</Link>
        </div>
      </div>
    </li>
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-5xl">{t.title}</h1>
        <Link href="/dashboard/tasks/new" className="btn-pill bg-arcade-fuel text-ink">{t.newTask}</Link>
      </div>

      {note === 'deleted' && (
        <p role="status" data-testid="task-deleted" className="mt-5 block w-fit rounded-xl border-2 border-ink bg-arcade-mint px-4 py-2 font-bold text-ink">
          {t.deleted}
        </p>
      )}

      <p
        data-testid="no-task-line"
        className={`mt-6 inline-block rounded-xl border-2 border-ink px-4 py-2 font-bold text-ink ${nothing.length ? 'bg-arcade-fuel' : 'bg-arcade-mint'}`}
      >
        {nothing.length ? t.noTask(nothing.length) : t.noTaskNone}
      </p>

      {all.length > 0 && (
        // Keyed on the address, so after a link back to this page the dropdowns show what is in effect, not the last pick.
        <form key={`${subteam?.id ?? ''}|${grouped}`} method="get" className="mt-6 flex flex-wrap items-end gap-3">
          <div className="max-w-full">
            <label className="label" htmlFor="subteam">{t.filterSubteam}</label>
            <select id="subteam" name="subteam" defaultValue={subteam?.id ?? ''} className="field !w-auto max-w-full">
              <option value="">{t.filterEverySubteam}</option>
              {subteams.map((s) => (
                <option key={s.id} value={s.id}>
                  {/* A no-break space indents a subteam that is part of another; plain spaces are dropped. */}
                  {s.parentName ? `\u00a0\u00a0${s.name}` : s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="group">{t.groupLabel}</label>
            <select id="group" name="group" defaultValue={grouped ? 'subteam' : ''} className="field !w-auto">
              <option value="">{t.groupNone}</option>
              <option value="subteam">{t.groupSubteam}</option>
            </select>
          </div>
          <button type="submit" className="btn-small">{t.filterGo}</button>
        </form>
      )}

      {subteam && (
        <p className="mt-4 flex flex-wrap items-center gap-3 text-paper/80">
          <span data-testid="task-filter-count">{t.filterShowing(tasks.length, all.length)}</span>
          <Link href={grouped ? '/dashboard/tasks?group=subteam' : '/dashboard/tasks'} className="btn-small">{t.filterShowAll}</Link>
        </p>
      )}

      {all.length === 0 ? (
        <p className="mt-8 text-lg text-paper/80">{t.empty}</p>
      ) : tasks.length === 0 ? (
        <p className="mt-8 text-lg text-paper/80">{t.filterNone(subteam?.name ?? '')}</p>
      ) : grouped ? (
        <div className="mt-8 space-y-8">
          {groupBySubteam(tasks, subteams).map((section) => {
            const parent = subteams.find((s) => s.id === section.subteamId)?.parentName ?? null;
            return (
              <section key={section.subteamId ?? 'none'} data-testid="task-group" data-group={section.name ?? ''}>
                <h2 className="flex items-baseline gap-3 text-2xl">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{section.name ?? t.groupNoSubteam}</span>
                  <span data-testid="task-group-count" className="text-base font-semibold text-paper/60">{section.tasks.length}</span>
                </h2>
                {parent && <p className="mt-0.5 text-sm text-paper/60">{copy.members.subteamPartOf(parent)}</p>}
                <ul className="mt-3 space-y-3">{section.tasks.map((task) => row(task, 'h3'))}</ul>
              </section>
            );
          })}
        </div>
      ) : (
        <ul className="mt-8 space-y-3">{tasks.map((task) => row(task, 'h2'))}</ul>
      )}
    </>
  );
}
