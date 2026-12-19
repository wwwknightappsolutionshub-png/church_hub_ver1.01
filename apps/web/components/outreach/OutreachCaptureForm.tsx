'use client';

import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  FLEXIBLE_PHONE_HINT,
  isLikelyUkPostcode,
  looksLikeUkPhone,
  OutreachCaptureSchema,
  sanitizePostalCode,
} from '@church-hub/shared-types';
import { z } from 'zod';
import { Loader2, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import type { AxiosError } from 'axios';
import { api } from '@/lib/api';
import {
  clearCachedForm,
  getCachedForm,
  queueOutreachCapture,
  OUTREACH_FORM_CACHE_ID,
} from '@/lib/offline-sync';
import { VoiceNotesField } from '@/components/outreach/VoiceNotesField';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  emailFormatError,
  filterPhoneTyping,
  parseOptionalFlexiblePhone,
} from '@/lib/contact-validation';
import {
  CONTACT_IDENTITY_EXISTS_MESSAGE,
  checkContactIdentity,
} from '@/lib/contact-identity';
import { cn } from '@/lib/utils';

const formSchema = OutreachCaptureSchema;
type FormData = z.infer<typeof formSchema>;

const EMPTY_FORM: Partial<FormData> = {
  firstName: '',
  lastName: '',
  phone: '',
  email: '',
  postcode: '',
  locationLabel: '',
  addressStreet: '',
  addressCity: '',
  addressState: '',
  addressCountry: '',
  addressPostal: '',
  notes: '',
  voiceNotes: '',
  referredBy: '',
  needsBusPickup: false,
  pickupAddress: '',
  busPickupNotes: '',
  photoConsent: false,
  gdprConsent: false,
  photoUrl: undefined,
  latitude: undefined,
  longitude: undefined,
  clientId: undefined,
  capturedAt: undefined,
};

interface OutreachCaptureFormProps {
  online: boolean;
  onSuccess: () => void;
  evangelistId?: string;
  qrCodeId?: string;
  campaignId?: string;
  canOverrideDuplicate?: boolean;
}

/** Remounts after each save so the form is blank for the next capture. */
export function OutreachCaptureForm(props: OutreachCaptureFormProps) {
  const [sessionKey, setSessionKey] = useState(0);
  return (
    <OutreachCaptureFormInner
      key={sessionKey}
      {...props}
      onReadyForNext={() => setSessionKey((k) => k + 1)}
    />
  );
}

function OutreachCaptureFormInner({
  online,
  onSuccess,
  evangelistId,
  qrCodeId,
  campaignId,
  canOverrideDuplicate,
  onReadyForNext,
}: OutreachCaptureFormProps & { onReadyForNext: () => void }) {
  const queryClient = useQueryClient();
  const [duplicateBlock, setDuplicateBlock] = useState<{
    matches: Array<{ followUpId: string; contactName: string; stage: string }>;
    payload: FormData;
  } | null>(null);
  const [postcodeHints, setPostcodeHints] = useState<string[]>([]);
  const [postcodeBusy, setPostcodeBusy] = useState(false);
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lookupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const allowDraftRestore = useRef(true);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { isSubmitting, errors },
  } = useForm<FormData>({
    resolver: zodResolver(formSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: EMPTY_FORM,
  });

  const needsBusPickup = watch('needsBusPickup');
  const voiceNotes = watch('voiceNotes') ?? '';
  const postcode = watch('postcode') ?? '';
  const phoneValue = watch('phone') ?? '';
  const emailValue = watch('email') ?? '';
  const [contactExists, setContactExists] = useState(false);
  const [contactChecking, setContactChecking] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void (async () => {
        const phoneNorm = parseOptionalFlexiblePhone(phoneValue);
        const emailErr = emailValue.trim() ? emailFormatError(emailValue) : null;
        if (!phoneNorm && (!emailValue.trim() || emailErr)) {
          setContactExists(false);
          return;
        }
        setContactChecking(true);
        try {
          const result = await checkContactIdentity({
            email: emailValue.trim() && !emailErr ? emailValue : undefined,
            phone: phoneNorm,
          });
          setContactExists(!result.available);
        } catch {
          setContactExists(false);
        } finally {
          setContactChecking(false);
        }
      })();
    }, 400);
    return () => window.clearTimeout(t);
  }, [emailValue, phoneValue]);

  const showIntlAddress =
    phoneValue.trim().replace(/[^\d+]/g, '').length >= 8 && !looksLikeUkPhone(phoneValue);

  useEffect(() => {
    if (showIntlAddress) {
      setValue('postcode', '');
      setValue('locationLabel', '');
      setValue('latitude', undefined);
      setValue('longitude', undefined);
      setPostcodeHints([]);
      return;
    }
    setValue('addressStreet', '');
    setValue('addressCity', '');
    setValue('addressState', '');
    setValue('addressCountry', '');
    setValue('addressPostal', '');
  }, [showIntlAddress, setValue]);

  useEffect(() => {
    let cancelled = false;
    getCachedForm(OUTREACH_FORM_CACHE_ID).then((cached) => {
      if (cancelled || !allowDraftRestore.current || !cached?.data) return;
      // Submitted payloads (clientId/capturedAt) must never re-fill the form after save/refresh.
      if (cached.data.clientId || cached.data.capturedAt) {
        void clearCachedForm(OUTREACH_FORM_CACHE_ID);
        return;
      }
      Object.entries(cached.data).forEach(([k, v]) => {
        if (v !== undefined) setValue(k as keyof FormData, v as never);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [setValue]);

  useEffect(() => {
    return () => {
      if (suggestTimer.current) clearTimeout(suggestTimer.current);
      if (lookupTimer.current) clearTimeout(lookupTimer.current);
    };
  }, []);

  const applyPostcodeLookup = async (code: string) => {
    const q = code.trim();
    if (q.length < 5 || !isLikelyUkPostcode(q)) return;
    setPostcodeBusy(true);
    try {
      const { data } = await api.get<{
        postcode: string;
        latitude: number;
        longitude: number;
        adminDistrict: string | null;
        parish: string | null;
        region: string | null;
      }>(`/geo/postcode/${encodeURIComponent(q)}`);
      setValue('postcode', data.postcode);
      setValue('latitude', data.latitude);
      setValue('longitude', data.longitude);
      const label = [data.parish, data.adminDistrict, data.region].filter(Boolean).join(', ');
      if (label) {
        setValue('locationLabel', label);
      }
      setPostcodeHints([]);
      toast.success(`Postcode found — location tagged (${data.latitude.toFixed(4)}, ${data.longitude.toFixed(4)})`);
    } catch {
      toast.error('UK postcode not found — you can still save with the code as entered');
    } finally {
      setPostcodeBusy(false);
    }
  };

  const onPostcodeChange = (value: string) => {
    const cleaned = sanitizePostalCode(value);
    const next = isLikelyUkPostcode(cleaned) ? cleaned.toUpperCase() : cleaned;
    setValue('postcode', next);
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    if (lookupTimer.current) clearTimeout(lookupTimer.current);
    const q = next.trim();
    if (q.length < 2 || !isLikelyUkPostcode(q)) {
      setPostcodeHints([]);
      return;
    }
    suggestTimer.current = setTimeout(() => {
      void (async () => {
        try {
          const { data } = await api.get<string[]>('/geo/postcode-autocomplete', {
            params: { q },
          });
          setPostcodeHints(Array.isArray(data) ? data : []);
        } catch {
          setPostcodeHints([]);
        }
      })();
    }, 280);

    const compact = q.replace(/\s+/g, '');
    if (compact.length >= 5 && compact.length <= 7) {
      lookupTimer.current = setTimeout(() => {
        void applyPostcodeLookup(q);
      }, 600);
    }
  };

  const prepareNextCapture = async () => {
    allowDraftRestore.current = false;
    await clearCachedForm(OUTREACH_FORM_CACHE_ID);
    reset(EMPTY_FORM);
    setPostcodeHints([]);
    onSuccess();
    onReadyForNext();
  };

  const submitCapture = async (payload: FormData, allowDuplicateOverride?: boolean) => {
    try {
      if (!navigator.onLine) {
        await queueOutreachCapture(payload as Record<string, unknown>);
        toast.success('Saved offline — will sync when connected');
        await prepareNextCapture();
        return;
      }
      await api.post('/outreach/capture', {
        ...payload,
        ...(allowDuplicateOverride ? { allowDuplicateOverride: true } : {}),
      });
      setDuplicateBlock(null);
      void queryClient.invalidateQueries({ queryKey: ['map', 'outreach'] });
      toast.success('Successfully Added');
      await prepareNextCapture();
    } catch (err) {
      const ax = err as AxiosError<{ code?: string; matches?: Array<{ followUpId: string; contactName: string; stage: string }> }>;
      if (ax.response?.status === 409 && ax.response.data?.code === 'DUPLICATE_JOURNEY') {
        setDuplicateBlock({
          matches: ax.response.data.matches ?? [],
          payload,
        });
        toast.error('Active Establishment journey already exists');
        return;
      }
      if (ax.response?.status === 409) {
        toast.error(CONTACT_IDENTITY_EXISTS_MESSAGE);
        return;
      }
      await queueOutreachCapture(payload as Record<string, unknown>);
      toast.info('Queued offline — will sync automatically');
      await prepareNextCapture();
    }
  };

  const onSubmit = async (data: FormData) => {
    if (contactExists) {
      toast.error(CONTACT_IDENTITY_EXISTS_MESSAGE);
      return;
    }
    const payload: FormData = {
      ...data,
      clientId: crypto.randomUUID(),
      capturedAt: new Date().toISOString(),
      evangelistId,
      qrCodeId,
      campaignId,
      photoConsent: false,
      photoUrl: undefined,
    };
    await submitCapture(payload);
  };

  /** Chrome ignores autocomplete=off unless fields start read-only. */
  const unlockAutofill = (e: React.FocusEvent<HTMLInputElement>) => {
    e.currentTarget.removeAttribute('readOnly');
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="space-y-4"
      autoComplete="off"
      data-lpignore="true"
      data-1p-ignore
      data-bwignore
      noValidate
    >
      <div className="rounded-lg border border-border/60 bg-muted/25 px-3 py-3 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">How to submit</p>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          <li>Enter the guest’s name and phone (email optional).</li>
          <li>Tick consent so your church can store their details lawfully.</li>
          <li>Submit — they appear as a New Contact in Establishment for follow-up.</li>
        </ul>
      </div>
      {duplicateBlock ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <p className="font-medium text-destructive">Duplicate journey detected</p>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-muted-foreground">
            {duplicateBlock.matches.map((m) => (
              <li key={m.followUpId}>
                {m.contactName} — stage {m.stage}{' '}
                <Link
                  href={`/dashboard/establishment?followUpId=${encodeURIComponent(m.followUpId)}`}
                  className="text-primary hover:underline"
                >
                  Open
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setDuplicateBlock(null)}>
              Cancel
            </Button>
            {canOverrideDuplicate ? (
              <Button
                type="button"
                size="sm"
                onClick={() => void submitCapture(duplicateBlock.payload, true)}
              >
                Leader: capture anyway
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {!online && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300/50 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
          <WifiOff className="h-4 w-4 shrink-0" />
          Offline mode — captures are stored locally until you reconnect.
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          placeholder="First name *"
          {...register('firstName')}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          readOnly
          onFocus={unlockAutofill}
          data-lpignore="true"
          data-1p-ignore
          data-form-type="other"
        />
        <Input
          placeholder="Last name"
          {...register('lastName')}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          readOnly
          onFocus={unlockAutofill}
          data-lpignore="true"
          data-1p-ignore
          data-form-type="other"
        />
        <div className="space-y-1">
          <Input
            placeholder="Phone (e.g. 07123 456789 or +234…) *"
            {...register('phone', {
              onChange: (e) => {
                e.target.value = filterPhoneTyping(e.target.value);
              },
            })}
            autoComplete="off"
            inputMode="tel"
            type="tel"
            readOnly
            onFocus={unlockAutofill}
            aria-invalid={!!errors.phone}
            aria-describedby={errors.phone ? 'outreach-phone-error' : 'outreach-phone-hint'}
            className={cn(errors.phone && 'border-destructive')}
            data-lpignore="true"
            data-1p-ignore
            data-form-type="other"
          />
          {errors.phone?.message ? (
            <p id="outreach-phone-error" className="text-xs text-destructive">
              {String(errors.phone.message)}
            </p>
          ) : (
            <p id="outreach-phone-hint" className="text-xs text-muted-foreground">
              {FLEXIBLE_PHONE_HINT}
            </p>
          )}
        </div>
        {contactChecking ? (
          <p className="sm:col-span-2 text-xs text-muted-foreground">Checking contact details…</p>
        ) : null}
        {contactExists ? (
          <p className="sm:col-span-2 text-xs font-medium text-destructive" role="alert">
            {CONTACT_IDENTITY_EXISTS_MESSAGE}
          </p>
        ) : null}
        <div className="space-y-1">
          <Input
            placeholder="Email (optional)"
            type="email"
            inputMode="email"
            {...register('email')}
            autoComplete="off"
            readOnly
            onFocus={unlockAutofill}
            aria-invalid={!!errors.email}
            className={cn(errors.email && 'border-destructive')}
            data-lpignore="true"
            data-1p-ignore
            data-form-type="other"
          />
          {errors.email?.message ? (
            <p className="text-xs text-destructive">{String(errors.email.message)}</p>
          ) : null}
        </div>
        <Input
          placeholder="Minister's Name"
          className="sm:col-span-2"
          {...register('referredBy')}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          readOnly
          onFocus={unlockAutofill}
          data-lpignore="true"
          data-1p-ignore
          data-form-type="other"
        />
        {showIntlAddress ? (
          <div className="sm:col-span-2 grid gap-3 sm:grid-cols-2 rounded-lg border border-border p-3">
            <p className="sm:col-span-2 text-xs text-muted-foreground">
              International contact — enter a structured address.
            </p>
            <div className="sm:col-span-2 space-y-1">
              <Input
                placeholder="Street address *"
                {...register('addressStreet')}
                autoComplete="off"
                aria-invalid={!!errors.addressStreet}
                className={cn(errors.addressStreet && 'border-destructive')}
              />
              {errors.addressStreet?.message ? (
                <p className="text-xs text-destructive">{String(errors.addressStreet.message)}</p>
              ) : null}
            </div>
            <div className="space-y-1">
              <Input
                placeholder="City *"
                {...register('addressCity')}
                autoComplete="off"
                aria-invalid={!!errors.addressCity}
                className={cn(errors.addressCity && 'border-destructive')}
              />
              {errors.addressCity?.message ? (
                <p className="text-xs text-destructive">{String(errors.addressCity.message)}</p>
              ) : null}
            </div>
            <Input placeholder="State / region" {...register('addressState')} autoComplete="off" />
            <div className="space-y-1">
              <Input
                placeholder="Country *"
                {...register('addressCountry')}
                autoComplete="off"
                aria-invalid={!!errors.addressCountry}
                className={cn(errors.addressCountry && 'border-destructive')}
              />
              {errors.addressCountry?.message ? (
                <p className="text-xs text-destructive">{String(errors.addressCountry.message)}</p>
              ) : null}
            </div>
            <Input
              placeholder="Postal / ZIP code"
              {...register('addressPostal', {
                onChange: (e) => {
                  e.target.value = sanitizePostalCode(e.target.value);
                },
              })}
              autoComplete="off"
            />
          </div>
        ) : (
          <>
            <div className="relative sm:col-span-2 space-y-1">
              <div className="flex gap-2">
                <Input
                  placeholder="UK postcode (e.g. DA1 1AA)"
                  value={postcode}
                  onChange={(e) => onPostcodeChange(e.target.value)}
                  onBlur={() => {
                    if ((postcode ?? '').trim().length >= 5 && isLikelyUkPostcode(postcode)) {
                      void applyPostcodeLookup(postcode);
                    }
                  }}
                  autoComplete="off"
                  data-lpignore="true"
                  data-1p-ignore
                />
                {isLikelyUkPostcode(postcode) ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={postcodeBusy || !(postcode ?? '').trim()}
                    onClick={() => void applyPostcodeLookup(postcode)}
                  >
                    {postcodeBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Lookup'}
                  </Button>
                ) : null}
              </div>
              {postcodeHints.length > 0 ? (
                <ul className="absolute z-20 mt-1 max-h-40 w-full overflow-auto rounded-md border bg-card shadow-md">
                  {postcodeHints.map((hint) => (
                    <li key={hint}>
                      <button
                        type="button"
                        className="w-full px-3 py-2 text-left text-sm hover:bg-muted"
                        onClick={() => {
                          setValue('postcode', hint);
                          setPostcodeHints([]);
                          void applyPostcodeLookup(hint);
                        }}
                      >
                        {hint}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="text-xs text-muted-foreground">Optional. UK postcodes can use Lookup.</p>
            </div>
            <Input
              placeholder="Location label (e.g. town centre or landmark)"
              className="sm:col-span-2"
              {...register('locationLabel')}
            />
          </>
        )}
        <div className="sm:col-span-2">
          <VoiceNotesField
            value={voiceNotes}
            onChange={(t) => {
              setValue('voiceNotes', t);
              setValue('notes', t);
            }}
          />
        </div>
      </div>

      <div className="rounded-lg border border-border p-4 space-y-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" {...register('needsBusPickup')} className="rounded" />
          Needs bus pickup to church
        </label>
        {needsBusPickup && (
          <>
            <Input
              placeholder="Pickup address (or use postal code above)"
              {...register('pickupAddress')}
            />
            <Input placeholder="Bus notes (e.g. Sunday 9am)" {...register('busPickupNotes')} />
          </>
        )}
      </div>

      <div className="rounded-lg border border-border p-4 space-y-2">
        <label className="flex items-start gap-2 text-sm font-medium">
          <input
            type="checkbox"
            {...register('gdprConsent')}
            className="mt-0.5 rounded"
            aria-invalid={!!errors.gdprConsent}
          />
          <span>
            I confirm this contact has consented to the church storing and processing their
            personal data for pastoral follow-up, in line with our{' '}
            <Link
              href="/legal/privacy-policy"
              target="_blank"
              className="font-medium text-primary hover:underline"
            >
              Privacy Policy
            </Link>
            .
          </span>
        </label>
        {errors.gdprConsent ? (
          <p className="text-xs text-destructive" role="alert">
            {errors.gdprConsent.message ?? 'GDPR consent is required to save this contact'}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">Required under UK GDPR before saving.</p>
        )}
      </div>

      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        Save Contact
      </Button>
    </form>
  );
}
