'use client';

import { useEffect, useState } from 'react';
import { notFound, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { Loader2 } from 'lucide-react';
import { EnterpriseHero, EnterpriseShell } from '@/components/layout/EnterpriseModuleShell';
import { api } from '@/lib/api';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { DISCIPLESHIP_SECTION_CODE } from '@/lib/member-nav';
import { memberHomePath } from '@/lib/session-role';

const COPY = {
  'winning-foundation': { title: 'Winning Foundation', description: 'Foundation class roll, teachers, and lesson outline.' },
  baptism: { title: 'Baptism', description: 'Class before water baptism — roll, teachers, and outline.' },
  bcc: { title: 'BCC', description: 'Believers class roll, teachers, and lesson outline.' },
  ldc: { title: 'LDC', description: 'Leadership development class roll, teachers, and outline.' },
  lcc: { title: 'LCC', description: 'Leadership commissioning class roll, teachers, and outline.' },
} as const;

type Person = { id: string; name: string };
type ClassView = {
  canLead: boolean;
  status: string;
  openCount: number;
  nextCode: string | null;
  registered: { id: string; memberId: string; name?: string }[];
  roll: { id: string; memberId: string; name?: string; status: string }[];
  completed: { id: string; memberId: string; name?: string }[];
  pending: { id: string; name?: string }[];
  teachers: { userId?: string; name: string }[];
  lessons: { id: string; title: string; body: string }[];
};

export default function DiscipleshipPage({ params }: { params: { section: string } }) {
  const section = params.section as keyof typeof COPY;
  if (!(section in COPY)) notFound();
  return <DiscipleshipShell section={section} />;
}

function DiscipleshipShell({ section }: { section: keyof typeof COPY }) {
  const router = useRouter();
  const access = useModuleAccess();
  const queryClient = useQueryClient();
  const code = DISCIPLESHIP_SECTION_CODE[section];
  const query = useQuery<ClassView, AxiosError>({
    queryKey: ['discipleship-class', code],
    queryFn: async () => (await api.get<ClassView>(`/discipleship/classes/${code}`)).data,
    enabled: !access.isLoading,
    retry: false,
  });
  const [memberQ, setMemberQ] = useState('');
  const [userQ, setUserQ] = useState('');
  const [leaderQ, setLeaderQ] = useState('');
  const [members, setMembers] = useState<Person[]>([]);
  const [users, setUsers] = useState<Person[]>([]);
  const [leaders, setLeaders] = useState<Person[]>([]);
  const [lessons, setLessons] = useState<{ title: string; body: string }[]>([]);
  const [importText, setImportText] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (query.data) setLessons(query.data.lessons.map((lesson) => ({ title: lesson.title, body: lesson.body })));
  }, [query.data]);

  useEffect(() => {
    if (access.isLoading || !query.isError) return;
    if (query.error.response?.status !== 403) return;
    router.replace(
      memberHomePath({
        isCellBranchWorkspaceUser: access.isCellBranchWorkspaceUser,
        workforceLeaderUnitIds: access.workforceLeaderUnitIds,
        unitAdminUnitIds: access.unitAdminUnitIds,
        unitDeputyUnitIds: access.unitDeputyUnitIds,
        establishmentLeaderUnitIds: access.establishmentLeaderUnitIds,
        canAccessFollowUp: access.canAccessFollowUp,
        establishmentMode: access.establishmentAccess?.mode,
      }),
    );
  }, [access, query.isError, query.error, router]);

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['discipleship-class', code] });
    await queryClient.invalidateQueries({ queryKey: ['discipleship-access'] });
  }

  async function run(path: string, body?: unknown, method: 'post' | 'put' | 'delete' = 'post') {
    setError('');
    try {
      if (method === 'delete') await api.delete(path);
      else if (method === 'put') await api.put(path, body);
      else await api.post(path, body);
      await refresh();
    } catch (err) {
      const axiosError = err as AxiosError<{ message?: string | string[] }>;
      const message = axiosError.response?.data?.message;
      setError(Array.isArray(message) ? message.join(' ') : message || 'That could not be saved.');
    }
  }

  if (access.isLoading || query.isLoading || (query.isError && query.error.response?.status === 403)) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const data = query.data;
  if (!data) {
    return <p className="p-6 text-sm text-muted-foreground">This class could not be loaded.</p>;
  }

  const panel = 'rounded-xl border border-border bg-card p-4 shadow-sm';
  const listBtn = 'text-xs font-medium text-primary underline-offset-2 hover:underline';

  return (
    <EnterpriseShell>
      <div data-testid={`discipleship-${section}`} className="space-y-6 pb-28">
        <EnterpriseHero
          eyebrow="Discipleship"
          title={COPY[section].title}
          description={`${COPY[section].description} ${data.status === 'OPEN' ? 'Open' : 'Closed'} · ${data.openCount} of 2 classes open.`}
          actions={
            data.canLead ? (
              data.status !== 'OPEN' ? (
                <button type="button" className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground" onClick={() => run(`/discipleship/classes/${code}/open`)}>
                  Open class
                </button>
              ) : (
                <button type="button" className="rounded-md border border-white/30 bg-white/10 px-3 py-2 text-sm text-white" onClick={() => run(`/discipleship/classes/${code}/complete`)}>
                  Mark class complete
                </button>
              )
            ) : null
          }
        />
        {error ? <p className="px-4 text-sm text-destructive sm:px-6">{error}</p> : null}
        {data.status === 'OPEN' ? (
          <section className={`${panel} mx-4 overflow-x-auto sm:mx-6 md:mx-8`}>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Students</h2>
            {data.registered.length + data.roll.length + data.completed.length === 0 ? (
              <p className="text-sm text-muted-foreground">No students yet.</p>
            ) : (
              <table className="w-full min-w-[28rem] border-collapse text-sm">
                <thead>
                  <tr className="border-b text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <th className="py-2 pr-3 font-semibold">Student</th>
                    <th className="py-2 pr-3 font-semibold">Status</th>
                    <th className="py-2 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.registered.map((person) => (
                    <tr key={person.id} className="border-b border-border/60">
                      <td className="py-2 pr-3">{person.name}</td>
                      <td className="py-2 pr-3">Registered</td>
                      <td className="py-2">
                        {data.canLead ? (
                          <button type="button" className={listBtn} onClick={() => run(`/discipleship/classes/${code}/start`, { enrollmentId: person.id })}>Start</button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                  {data.roll.map((person) => (
                    <tr key={person.id} className="border-b border-border/60">
                      <td className="py-2 pr-3">{person.name}</td>
                      <td className="py-2 pr-3">In class</td>
                      <td className="py-2">
                        {data.canLead && data.nextCode ? (
                          <button type="button" className={listBtn} onClick={() => run(`/discipleship/classes/${code}/advance`, { enrollmentId: person.id })}>Advance</button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                  {data.completed.map((person) => (
                    <tr key={person.id} className="border-b border-border/60">
                      <td className="py-2 pr-3">{person.name}</td>
                      <td className="py-2 pr-3">Completed</td>
                      <td className="py-2" />
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {data.canLead ? (
              <label className="mt-3 block text-xs font-medium text-muted-foreground">
                Add congregant
                <input className="mt-1 block h-10 w-full rounded-md border px-3 text-sm" value={memberQ} onChange={(event) => {
                  const value = event.target.value;
                  setMemberQ(value);
                  if (value.trim().length < 2) return setMembers([]);
                  void api.get<Person[]>(`/discipleship/member-search?q=${encodeURIComponent(value)}`).then((res) => setMembers(res.data));
                }} />
              </label>
            ) : null}
            {members.map((person) => (
              <button key={person.id} type="button" className="mt-1 block text-sm underline" onClick={() => { setMembers([]); setMemberQ(''); void run(`/discipleship/classes/${code}/enroll`, { memberId: person.id }); }}>
                {person.name}
              </button>
            ))}
          </section>
        ) : (
        <div className="grid gap-4 px-4 sm:px-6 md:px-8 md:grid-cols-3">
          <section className={panel}>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Registered</h2>
            {data.registered.length === 0 ? <p className="text-sm text-muted-foreground">No one is registered yet.</p> : null}
            <ul className="space-y-2">
              {data.registered.map((person) => (
                <li key={person.id} className="flex items-center justify-between gap-2 border-b border-border/60 py-1.5 text-sm last:border-0">
                  <span>{person.name}</span>
                  {data.canLead ? (
                    <button type="button" className={listBtn} onClick={() => run(`/discipleship/classes/${code}/start`, { enrollmentId: person.id })}>Start</button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
          <section className={panel}>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">In class</h2>
            {data.roll.length === 0 ? <p className="text-sm text-muted-foreground">No active students.</p> : null}
            <ul className="space-y-2">
              {data.roll.map((person) => (
                <li key={person.id} className="flex items-center justify-between gap-2 border-b border-border/60 py-1.5 text-sm last:border-0">
                  <span>{person.name}</span>
                  {data.canLead && data.nextCode ? (
                    <button type="button" className={listBtn} onClick={() => run(`/discipleship/classes/${code}/advance`, { enrollmentId: person.id })}>Advance</button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
          <section className={panel}>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Completed</h2>
            {data.completed.length === 0 ? <p className="text-sm text-muted-foreground">No completions yet.</p> : null}
            <ul className="space-y-2">
              {data.completed.map((person) => (
                <li key={person.id} className="border-b border-border/60 py-1.5 text-sm last:border-0">{person.name}</li>
              ))}
            </ul>
          </section>
        </div>
        )}
        <div className="grid gap-4 px-4 sm:px-6 md:px-8 lg:grid-cols-2">
          {data.pending.length > 0 ? (
            <section className={panel}>
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Waiting for confirmation</h2>
              {data.pending.map((person) => (
                <p key={person.id} className="flex items-center justify-between border-b border-border/60 py-1.5 text-sm last:border-0">
                  {person.name}
                  {data.canLead ? (
                    <button type="button" className={listBtn} onClick={() => run(`/discipleship/classes/${code}/confirm`, { enrollmentId: person.id })}>Confirm</button>
                  ) : null}
                </p>
              ))}
            </section>
          ) : null}
          <section className={panel}>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Teachers</h2>
            {data.teachers.map((teacher) => (
              <p key={teacher.userId ?? teacher.name} className="flex items-center justify-between border-b border-border/60 py-1.5 text-sm last:border-0">
                {teacher.name}
                {data.canLead && teacher.userId ? (
                  <button type="button" className={listBtn} onClick={() => run(`/discipleship/classes/${code}/teachers/${teacher.userId}`, undefined, 'delete')}>Remove</button>
                ) : null}
              </p>
            ))}
            {data.canLead ? (
              <label className="mt-3 block text-xs font-medium text-muted-foreground">
                Assign teacher
                <input className="mt-1 block h-10 w-full rounded-md border px-3 text-sm" value={userQ} onChange={(event) => {
                  const value = event.target.value;
                  setUserQ(value);
                  if (value.trim().length < 2) return setUsers([]);
                  void api.get<Person[]>(`/discipleship/user-search?q=${encodeURIComponent(value)}`).then((res) => setUsers(res.data));
                }} />
              </label>
            ) : null}
            {users.map((person) => (
              <button key={person.id} type="button" className="mt-1 block text-sm underline" onClick={() => { setUsers([]); setUserQ(''); void run(`/discipleship/classes/${code}/teachers`, { userId: person.id }); }}>
                {person.name}
              </button>
            ))}
          </section>
          <section className={panel}>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Lesson outline</h2>
            {lessons.map((lesson, index) => (
              <div key={`${lesson.title}-${index}`} className="mb-3 space-y-1">
                <input className="block h-10 w-full rounded-md border px-3 text-sm" value={lesson.title} disabled={!data.canLead} onChange={(event) => setLessons((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, title: event.target.value } : item))} />
                <textarea className="block w-full rounded-md border px-3 py-2 text-sm" rows={3} value={lesson.body} disabled={!data.canLead} onChange={(event) => setLessons((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, body: event.target.value } : item))} />
              </div>
            ))}
            {data.canLead ? (
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={listBtn} onClick={() => setLessons((current) => [...current, { title: 'Lesson', body: '' }])}>Add lesson</button>
                <button type="button" className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground" onClick={() => run(`/discipleship/classes/${code}/lessons`, { lessons }, 'put')}>Save outline</button>
              </div>
            ) : null}
            {data.canLead ? (
              <label className="mt-4 block text-xs font-medium text-muted-foreground">
                Import (one line: Title | notes)
                <textarea className="mt-1 block w-full rounded-md border px-3 py-2 text-sm" rows={4} value={importText} onChange={(event) => setImportText(event.target.value)} />
                <button type="button" className="mt-2 rounded-md border px-3 py-2 text-sm" onClick={() => run(`/discipleship/classes/${code}/lessons/import`, { text: importText })}>Import outline</button>
              </label>
            ) : null}
          </section>
        </div>
        {access.isChurchStaff ? (
          <section className={`${panel} mx-4 mb-4 sm:mx-6 md:mx-8`}>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Discipleship Leader</h2>
            <input className="block h-10 w-full max-w-sm rounded-md border px-3 text-sm" value={leaderQ} placeholder="Search a person" onChange={(event) => {
              const value = event.target.value;
              setLeaderQ(value);
              if (value.trim().length < 2) return setLeaders([]);
              void api.get<Person[]>(`/discipleship/user-search?q=${encodeURIComponent(value)}`).then((res) => setLeaders(res.data)).catch(() => setLeaders([]));
            }} />
            {leaders.map((person) => (
              <button key={person.id} type="button" className="mt-2 block text-sm underline" onClick={() => { setLeaders([]); setLeaderQ(''); void run('/discipleship/leaders', { userId: person.id }); }}>
                Assign {person.name}
              </button>
            ))}
          </section>
        ) : null}
      </div>
    </EnterpriseShell>
  );
}
