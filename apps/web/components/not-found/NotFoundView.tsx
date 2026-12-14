'use client';

import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Home } from 'lucide-react';
import { MarketingHeader } from '@/components/marketing/MarketingHeader';
import { Button } from '@/components/ui/button';

export function NotFoundView() {
  const reduceMotion = useReducedMotion();

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background text-foreground">
      <MarketingHeader />

      <main className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-6 py-12 text-center">
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          <motion.div
            className="absolute -left-24 top-1/4 h-72 w-72 rounded-full bg-primary/10 blur-3xl"
            animate={reduceMotion ? undefined : { scale: [1, 1.12, 1], opacity: [0.35, 0.55, 0.35] }}
            transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.div
            className="absolute -right-16 bottom-1/4 h-80 w-80 rounded-full bg-secondary/15 blur-3xl"
            animate={reduceMotion ? undefined : { scale: [1.08, 0.95, 1.08], opacity: [0.25, 0.45, 0.25] }}
            transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut', delay: 0.5 }}
          />
          <motion.div
            className="absolute left-1/2 top-8 h-px w-[min(90vw,28rem)] -translate-x-1/2 bg-gradient-to-r from-transparent via-border to-transparent"
            initial={{ opacity: 0, scaleX: 0 }}
            animate={{ opacity: 1, scaleX: 1 }}
            transition={{ duration: 0.8, delay: 0.2 }}
          />
        </div>

        <motion.p
          className="relative text-xs font-semibold uppercase tracking-[0.22em] text-secondary"
          initial={reduceMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
        >
          404
        </motion.p>

        <motion.div
          className="relative mt-4 font-heading text-[clamp(4.5rem,18vw,8rem)] font-bold leading-none tracking-tighter text-primary/15"
          aria-hidden
          animate={reduceMotion ? undefined : { y: [0, -6, 0] }}
          transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
        >
          404
        </motion.div>

        <motion.h1
          className="relative -mt-[0.55em] font-heading text-3xl font-bold sm:text-4xl"
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.1 }}
        >
          This page is not available
        </motion.h1>

        <motion.p
          className="relative mt-3 max-w-md text-sm text-muted-foreground"
          initial={reduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.18 }}
        >
          This link is missing or out of date.
        </motion.p>

        <motion.div
          className="relative mt-10"
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.28 }}
        >
          <Button asChild size="lg" className="shadow-brand gap-2">
            <Link href="/">
              <Home className="h-4 w-4" aria-hidden />
              Church_Hub home
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </Button>
        </motion.div>
      </main>
    </div>
  );
}