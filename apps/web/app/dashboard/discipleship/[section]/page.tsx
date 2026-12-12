'use client';

import { useEffect, useRef, useState } from 'react';
import { notFound, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { Eye, FileSpreadsheet, Loader2, Save, Trash2, Upload, UserPlus } from 'lucide-react';
import { EnterpriseHero, EnterpriseShell } from '@/components/layout/EnterpriseModuleShell';
import { api } from '@/lib/api';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { DISCIPLESHIP_SECTION_CODE } from '@/lib/member-nav';
import { isTenantModuleEnabled } from '@/lib/tenant-modules';
import { memberHomePath } from '@/lib/session-role';

const COPY = {
  'winning-foundation': { title: 'Winning Foundation', description: 'Foundation class roll, teachers, and lesson outline.' },
  baptism: { title: 'Baptism', description: 'Class before water baptism — roll, teachers, and outline.' },
  bcc: { title: 'BCC', description: 'Believers class roll, teachers, and lesson outline.' },
  ldc: { title: 'LDC', description: 'Leadership development class roll, teachers, and outline.' },
  lcc: { title: 'LCC', description: 'Leadership commissioning class roll, teachers, and outline.' },
} as const;

type Person = { id: string; name: string };
type StudentRow = {
  id: string;
  serial: number;
  studentNumber: string;
  name?: string;
  email: string;
  lecturesAttended: number;
  status: string;
};
type OutlineFile = { id: string; fileName: string; mimeType: string; sizeBytes: number };
type ClassView = {
  canLead: boolean;
  canTeach: boolean;
  status: string;
  openCount: number;
  nextCode: string | null;
  students: StudentRow[];
  registered: { id: string; memberId: string; name?: string }[];
  roll: { id: string; memberId: string; name?: string; status: string }[];
  completed: { id: string; memberId: string; name?: string }[];
  pending: { id: string; name?: string }[];
  teachers: { userId?: string; name: string }[];
  lessons: { id: string; title: string; body: string }[];
  outlineFiles: OutlineFile[];
  imported?: number;
  skipped?: Array<{ row: number; reason: string }>;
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
  const moduleOn = isTenantModuleEnabled(access.enabledModules, 'discipleship');
  const query = useQuery<ClassView, AxiosError>({
    queryKey: ['discipleship-class', code],
    queryFn: async () => (await api.get<ClassView>(`/discipleship/classes/${code}`)).data,
    enabled: !access.isLoading && moduleOn,
    retry: false,
  });
  const [memberQ, setMemberQ] = useState('');
  const [userQ, setUserQ] = useState('');
  const [leaderQ, setLeaderQ] = useState('');
  const [members, setMembers] = useState<Person[]>([]);
  const [users, setUsers] = useState<Person[]>([]);
  const [leaders, setLeaders] = useState<Person[]>([]);
  const [lessons, setLessons] = useState<{ title: string; body: string }[]>([]);
  const [error, setError] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [pendingOutline, setPendingOutline] = useState<File | null>(null);
  const outlineInput = useRef<HTMLInputElement>(null);
  const excelInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (access.isLoading) return;
    if (!moduleOn) router.replace('/dashboard');
  }, [access.isLoading, moduleOn, router]);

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

  async function previewOutline(id: string) {
    setError('');
    try {
      const res = await api.get<Blob>(`/discipleship/classes/${code}/outlines/${id}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      setError('That outline could not be opened.');
    }
  }

  async function uploadOutline() {
    if (!pendingOutline) return;
    setError('');
    try {
      const form = new FormData();
      form.append('file', pendingOutline);
      await api.post(`/discipleship/classes/${code}/outlines`, form);
      setPendingOutline(null);
      await refresh();
    } catch (err) {
      const axiosError = err as AxiosError<{ message?: string | string[] }>;
      const message = axiosError.response?.data?.message;
      setError(Array.isArray(message) ? message.join(' ') : message || 'That outline could not be saved.');
    }
  }

  async function importStudents(file: File) {
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await api.post<ClassView>(`/discipleship/classes/${code}/students/import`, form);
      if (res.data.skipped?.length) {
        setError(res.data.skipped.map((item) => `Row ${item.row}: ${item.reason}`).join(' '));
      }
      await refresh();
    } catch (err) {
      const axiosError = err as AxiosError<{ message?: string | string[] }>;
      const message = axiosError.response?.data?.message;
      setError(Array.isArray(message) ? message.join(' ') : message || 'Students could not be imported.');
    }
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
      <div data-testid={`discipleship-${section}`} className="min-w-0 max-w-full space-y-6 overflow-x-clip pb-28">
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
        <section className={`${panel} mx-4 min-w-0 max-w-full sm:mx-6 md:mx-8`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Students</h2>
            {data.canLead ? (
              <div className="flex flex-wrap gap-2">
                <button type="button" className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm" onClick={() => setAddOpen((open) => !open)}>
                  <UserPlus className="h-4 w-4" /> Add student
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm"
                  onClick={() => {
                    void api.get<Blob>(`/discipleship/classes/${code}/students/template`, { responseType: 'blob' }).then((res) => {
                      const url = URL.createObjectURL(res.data);
                      const link = document.createElement('a');
                      link.href = url;
                      link.download = 'discipleship-students-template.xlsx';
                      link.click();
                      URL.revokeObjectURL(url);
                    });
                  }}
                >
                  <FileSpreadsheet className="h-4 w-4" /> Sample Excel
                </button>
                <button type="button" className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground" onClick={() => excelInput.current?.click()}>
                  Import students
                </button>
                <input
                  ref={excelInput}
                  type="file"
                  accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void importStudents(file);
                  }}
                />
              </div>
            ) : null}
          </div>
          {addOpen && data.canLead ? (
            <label className="mb-3 block text-xs font-medium text-muted-foreground">
              Search congregant
              <input className="mt-1 block h-10 w-full rounded-md border px-3 text-sm" value={memberQ} onChange={(event) => {
                const value = event.target.value;
                setMemberQ(value);
                if (value.trim().length < 2) return setMembers([]);
                void api.get<Person[]>(`/discipleship/member-search?q=${encodeURIComponent(value)}`).then((res) => setMembers(res.data));
              }} />
            </label>
          ) : null}
          {members.map((person) => (
            <button key={person.id} type="button" className="mt-1 block text-sm underline" onClick={() => { setMembers([]); setMemberQ(''); setAddOpen(false); void run(`/discipleship/classes/${code}/enroll`, { memberId: person.id }); }}>
              {person.name}
            </button>
          ))}
          {(data.students ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No students yet.</p>
          ) : (
            <>
              <ul className="divide-y divide-border/60 lg:hidden">
                {(data.students ?? []).map((person) => (
                  <li key={person.id} className="space-y-1 py-3 text-sm">
                    <p className="font-medium text-foreground">{person.name}</p>
                    <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs">
                      <dt className="text-muted-foreground">Serial</dt>
                      <dd className="min-w-0 break-words">{person.serial}</dd>
                      <dt className="text-muted-foreground">Student no.</dt>
                      <dd className="min-w-0 break-words">{person.studentNumber || '—'}</dd>
                      <dt className="text-muted-foreground">Email</dt>
                      <dd className="min-w-0 break-all">{person.email || '—'}</dd>
                      <dt className="text-muted-foreground">Lectures</dt>
                      <dd>{person.lecturesAttended}</dd>
                    </dl>
                  </li>
                ))}
              </ul>
              <div className="hidden min-w-0 overflow-x-auto lg:block">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      <th className="py-2 pr-3 font-semibold">Serial No</th>
                      <th className="py-2 pr-3 font-semibold">Student Number</th>
                      <th className="py-2 pr-3 font-semibold">Student Name</th>
                      <th className="py-2 pr-3 font-semibold">Student Email</th>
                      <th className="py-2 font-semibold">Lectures attended</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.students ?? []).map((person) => (
                      <tr key={person.id} className="border-b border-border/60">
                        <td className="py-2 pr-3">{person.serial}</td>
                        <td className="py-2 pr-3">{person.studentNumber || '—'}</td>
                        <td className="py-2 pr-3">{person.name}</td>
                        <td className="max-w-[16rem] break-all py-2 pr-3">{person.email || '—'}</td>
                        <td className="py-2">{person.lecturesAttended}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
        <div className="grid min-w-0 gap-4 px-4 sm:px-6 md:px-8 lg:grid-cols-2">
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
          <section className={`${panel} min-w-0`}>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Lesson outline</h2>
            {(data.outlineFiles ?? []).map((file) => (
              <div key={file.id} className="mb-2 flex min-w-0 flex-col gap-2 border-b border-border/60 py-2 text-sm last:border-0 sm:flex-row sm:items-center sm:justify-between">
                <span className="min-w-0 break-all">{file.fileName}</span>
                <span className="flex shrink-0 gap-1">
                  <button type="button" title="Preview" className="rounded-md border p-1.5" onClick={() => void previewOutline(file.id)}>
                    <Eye className="h-4 w-4" />
                  </button>
                  {data.canLead ? (
                    <button type="button" title="Delete" className="rounded-md border p-1.5" onClick={() => void run(`/discipleship/classes/${code}/outlines/${file.id}`, undefined, 'delete')}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </span>
              </div>
            ))}
            {data.canLead ? (
              <div className="mt-3 space-y-2">
                <input
                  ref={outlineInput}
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    event.target.value = '';
                    if (!file) return;
                    if (file.size > 2 * 1024 * 1024) {
                      setError('File must be 2MB or smaller');
                      return;
                    }
                    const ok = /\.pdf$/i.test(file.name) || /\.docx$/i.test(file.name);
                    if (!ok) {
                      setError('Only PDF and DOCX files are allowed');
                      return;
                    }
                    setPendingOutline(file);
                  }}
                />
                <button type="button" className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm" onClick={() => outlineInput.current?.click()}>
                  <Upload className="h-4 w-4" /> Import outline
                </button>
                {pendingOutline ? (
                  <div className="flex min-w-0 flex-col gap-2 rounded-md border px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between">
                    <span className="min-w-0 break-all">{pendingOutline.name}</span>
                    <span className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        title="Preview"
                        className="rounded-md border p-1.5"
                        onClick={() => window.open(URL.createObjectURL(pendingOutline), '_blank', 'noopener,noreferrer')}
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                      <button type="button" title="Save" className="rounded-md border p-1.5" onClick={() => void uploadOutline()}>
                        <Save className="h-4 w-4" />
                      </button>
                      <button type="button" title="Delete" className="rounded-md border p-1.5" onClick={() => setPendingOutline(null)}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}
            {lessons.map((lesson, index) => (
              <div key={`${lesson.title}-${index}`} className="mb-3 mt-4 space-y-1">
                <input className="block h-10 w-full rounded-md border px-3 text-sm" value={lesson.title} disabled={!data.canLead} onChange={(event) => setLessons((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, title: event.target.value } : item))} />
                <textarea className="block w-full rounded-md border px-3 py-2 text-sm" rows={3} value={lesson.body} disabled={!data.canLead} onChange={(event) => setLessons((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, body: event.target.value } : item))} />
              </div>
            ))}
            {data.canLead ? (
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={listBtn} onClick={() => setLessons((current) => [...current, { title: 'Lesson', body: '' }])}>Add lesson</button>
                <button type="button" className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground" onClick={() => run(`/discipleship/classes/${code}/lessons`, { lessons }, 'put')}>Save notes</button>
              </div>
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
