'use client';

import { useState } from 'react';
import { Loader2, Mail, MessageCircle, Send, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { CHANNEL_LABELS } from '@/lib/follow-up';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useApiQuery } from '@/lib/hooks/use-api-query';
import { useModuleAccess } from '@/lib/hooks/use-module-access';
import { isEstablishmentReadOnly } from '@/lib/establishment-access';

interface Template {
  id: string;
  name: string;
  channel: string;
  subject?: string | null;
  body: string;
}

const channelIcon: Record<string, typeof Mail> = {
  EMAIL: Mail,
  WHATSAPP: MessageCircle,
  SMS: Smartphone,
};

export function FollowUpMessageTemplatesPanel({
  followUpId,
  contactName,
  onSent,
}: {
  followUpId?: string | null;
  contactName?: string | null;
  onSent?: () => void;
}) {
  const { establishmentAccess } = useModuleAccess();
  const readOnly = isEstablishmentReadOnly(establishmentAccess);
  const canMutate = establishmentAccess.canMutate && !readOnly;
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data: templates = [], isLoading } = useApiQuery<Template[]>(
    ['follow-up-templates'],
    '/follow-up/templates',
  );

  const sendTemplate = async (templateId: string) => {
    if (!followUpId) {
      toast.error('Open a contact from the pipeline or calendar first');
      return;
    }
    setBusyId(templateId);
    try {
      await api.post(`/follow-up/${followUpId}/send-template`, { templateId });
      toast.success('Message sent');
      onSent?.();
    } catch {
      toast.error('Could not send — check contact permissions and channel settings');
    } finally {
      setBusyId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        SMS, WhatsApp, and email templates. Use {'{{name}}'} and {'{{church}}'} placeholders.
      </p>
      {followUpId && contactName ? (
        <p className="text-sm font-medium text-foreground">
          Sending for: <span className="text-primary">{contactName}</span>
        </p>
      ) : (
        <p className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
          Select a contact from the pipeline or calendar to enable Send now.
        </p>
      )}
      <div className="space-y-3">
        {templates.map((tpl) => {
          const Icon = channelIcon[tpl.channel] ?? Send;
          const preview = contactName
            ? tpl.body.replace(/\{\{name\}\}/gi, contactName)
            : tpl.body;
          return (
            <div key={tpl.id} className="rounded-lg border border-border bg-card p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-primary" aria-hidden />
                  <p className="text-sm font-semibold">{tpl.name}</p>
                </div>
                <Badge variant="outline">{CHANNEL_LABELS[tpl.channel] ?? tpl.channel}</Badge>
              </div>
              {tpl.subject ? (
                <p className="mt-2 text-xs text-muted-foreground">Subject: {tpl.subject}</p>
              ) : null}
              <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{preview}</p>
              {canMutate ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3"
                  disabled={!followUpId || busyId === tpl.id}
                  onClick={() => void sendTemplate(tpl.id)}
                >
                  {busyId === tpl.id ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  Send now
                </Button>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}