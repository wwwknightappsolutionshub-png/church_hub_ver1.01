'use client';

import { redirect } from 'next/navigation';

export default function WsfLegacyRedirect() {
  redirect('/dashboard/cell-minister');
}