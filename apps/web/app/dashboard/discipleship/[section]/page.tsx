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
  'winning-foundation': { title: 'Winning Foundation', description: 'Winning Foundation' },
  baptism: { title: 'Baptism', description: 'Baptism' },
  bcc: { title: 'BCC', description: 'BCC' },
  ldc: { title: 'LDC', description: 'LDC' },
  lcc: { title: 'LCC', description: 'LCC' },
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
  teachers: { userId: string; name: string }[];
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

  return (
    <EnterpriseShell>
      <div data-testid={`discipleship-${section}`} className="space-y-6">
        <EnterpriseHero eyebrow="Discipleship" title={COPY[section].title} description={`${data.status === 'OPEN' ? 'Open' : 'Closed'} · ${data.openCount} of 2 classes open`} />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {data.canLead && data.status !== 'OPEN' ? (
          <button type="button" className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground" onClick={() => run(`/discipleship/classes/${code}/open`)}>
            Open class
          </button>
        ) : null}
        {data.canLead && data.status === 'OPEN' ? (
          <button type="button" className="rounded-md border px-3 py-2 text-sm" onClick={() => run(`/discipleship/classes/${code}/complete`)}>
            Mark class complete
          </button>
        ) : null}
        <section className="space-y-2">
          <h2 className="text-sm font-semibold">Registered</h2>
          {data.registered.length === 0 ? <p className="text-sm text-muted-foreground">No one is registered yet.</p> : null}
          {data.registered.map((person) => (
            <p key={person.id} className="text-sm">
              {person.name}
              {data.canLead ? (
                <button type="button" className="ml-2 underline" onClick={() => run(`/discipleship/classes/${code}/start`, { enrollmentId: person.id })}>Start</button>
              ) : null}
            </p>
          ))}
        </section>
        <section className="space-y-2">
          <h2 className="text-sm font-semibold">In class</h2>
          {data.roll.length === 0 ? <p className="text-sm text-muted-foreground">No active students.</p> : null}
          {data.roll.map((person) => (
            <p key={person.id} className="text-sm">
              {person.name}
              {data.canLead && data.nextCode ? (
                <button type="button" className="ml-2 underline" onClick={() => run(`/discipleship/classes/${code}/advance`, { enrollmentId: person.id })}>Advance to {data.nextCode.replace(/_/g, ' ')}</button>
              ) : null}
            </p>
          ))}
        </section>
        <section className="space-y-2">
          <h2 className="text-sm font-semibold">Completed</h2>
          {data.completed.length === 0 ? <p className="text-sm text-muted-foreground">No completions yet.</p> : null}
          {data.completed.map((person) => (
            <p key={person.id} className="text-sm">{person.name}</p>
          ))}
          {data.canLead && data.status === 'OPEN' ? (
            <label className="block text-sm">
              Add congregant
              <input className="mt-1 block h-10 w-full max-w-sm rounded-md border px-3" value={memberQ} onChange={(event) => {
                const value = event.target.value;
                setMemberQ(value);
                if (value.trim().length < 2) return setMembers([]);
                void api.get<Person[]>(`/discipleship/member-search?q=${encodeURIComponent(value)}`).then((res) => setMembers(res.data));
              }} />
            </label>
          ) : null}
          {members.map((person) => (
            <button key={person.id} type="button" className="block text-sm underline" onClick={() => { setMembers([]); setMemberQ(''); void run(`/discipleship/classes/${code}/enroll`, { memberId: person.id }); }}>
              {person.name}
            </button>
          ))}
        </section>
        {data.pending.length > 0 ? (
          <section className="space-y-2">
            <h2 className="text-sm font-semibold">Waiting for confirmation</h2>
            {data.pending.map((person) => (
              <p key={person.id} className="text-sm">
                {person.name}
                {data.canLead ? (
                  <button type="button" className="ml-2 underline" onClick={() => run(`/discipleship/classes/${code}/confirm`, { enrollmentId: person.id })}>Confirm</button>
                ) : null}
              </p>
            ))}
          </section>
        ) : null}
        <section className="space-y-2">
          <h2 className="text-sm font-semibold">Teachers</h2>
          {data.teachers.map((teacher) => (
            <p key={teacher.userId} className="text-sm">
              {teacher.name}
              {data.canLead ? (
                <button type="button" className="ml-2 underline" onClick={() => run(`/discipleship/classes/${code}/teachers/${teacher.userId}`, undefined, 'delete')}>Remove</button>
              ) : null}
            </p>
          ))}
          {data.canLead ? (
            <label className="block text-sm">
              Assign teacher
              <input className="mt-1 block h-10 w-full max-w-sm rounded-md border px-3" value={userQ} onChange={(event) => {
                const value = event.target.value;
                setUserQ(value);
                if (value.trim().length < 2) return setUsers([]);
                void api.get<Person[]>(`/discipleship/user-search?q=${encodeURIComponent(value)}`).then((res) => setUsers(res.data));
              }} />
            </label>
          ) : null}
          {users.map((person) => (
            <button key={person.id} type="button" className="block text-sm underline" onClick={() => { setUsers([]); setUserQ(''); void run(`/discipleship/classes/${code}/teachers`, { userId: person.id }); }}>
              {person.name}
            </button>
          ))}
        </section>
        <section className="space-y-2">
          <h2 className="text-sm font-semibold">Lesson outline</h2>
          {lessons.map((lesson, index) => (
            <div key={`${lesson.title}-${index}`} className="space-y-1">
              <input className="block h-10 w-full max-w-lg rounded-md border px-3 text-sm" value={lesson.title} disabled={!data.canLead} onChange={(event) => setLessons((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, title: event.target.value } : item))} />
              <textarea className="block w-full max-w-lg rounded-md border px-3 py-2 text-sm" rows={3} value={lesson.body} disabled={!data.canLead} onChange={(event) => setLessons((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, body: event.target.value } : item))} />
            </div>
          ))}
          {data.canLead ? (
            <>
              <button type="button" className="text-sm underline" onClick={() => setLessons((current) => [...current, { title: 'Lesson', body: '' }])}>Add lesson</button>
              <button type="button" className="ml-3 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground" onClick={() => run(`/discipleship/classes/${code}/lessons`, { lessons }, 'put')}>Save outline</button>
              <label className="block text-sm">
                Import (one line: Title | notes)
                <textarea className="mt-1 block w-full max-w-lg rounded-md border px-3 py-2" rows={4} value={importText} onChange={(event) => setImportText(event.target.value)} />
              </label>
              <button type="button" className="rounded-md border px-3 py-2 text-sm" onClick={() => run(`/discipleship/classes/${code}/lessons/import`, { text: importText })}>Import outline</button>
            </>
          ) : null}
        </section>
        {access.isChurchStaff ? (
          <section className="space-y-2">
            <h2 className="text-sm font-semibold">Discipleship Leader</h2>
            <input className="block h-10 w-full max-w-sm rounded-md border px-3 text-sm" value={leaderQ} placeholder="Search a person" onChange={(event) => {
              const value = event.target.value;
              setLeaderQ(value);
              if (value.trim().length < 2) return setLeaders([]);
              void api.get<Person[]>(`/discipleship/user-search?q=${encodeURIComponent(value)}`).then((res) => setLeaders(res.data)).catch(() => setLeaders([]));
            }} />
            {leaders.map((person) => (
              <button key={person.id} type="button" className="block text-sm underline" onClick={() => { setLeaders([]); setLeaderQ(''); void run('/discipleship/leaders', { userId: person.id }); }}>
                Assign {person.name}
              </button>
            ))}
          </section>
        ) : null}
      </div>
    </EnterpriseShell>
  );
}
