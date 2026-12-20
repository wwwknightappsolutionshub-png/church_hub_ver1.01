#!/usr/bin/env node
/**
 * Exit non-zero if OWASP ZAP baseline JSON report contains High-risk alerts.
 * Usage: node scripts/security/zap-fail-on-high.mjs artifacts/zap/zap-baseline-report.json
 */
import { readFileSync } from 'fs';

const path = process.argv[2];
if (!path) {
  console.error('Usage: zap-fail-on-high.mjs <zap-baseline-report.json>');
  process.exit(2);
}

const raw = readFileSync(path, 'utf8');
const report = JSON.parse(raw);
const sites = Array.isArray(report.site) ? report.site : report.site ? [report.site] : [];
let high = 0;
let medium = 0;

for (const site of sites) {
  const alerts = Array.isArray(site.alerts) ? site.alerts : site.alerts ? [site.alerts] : [];
  for (const alert of alerts) {
    const code = String(alert.riskcode ?? alert.riskCode ?? '');
    if (code === '3') high += 1;
    if (code === '2') medium += 1;
  }
}

console.log(`ZAP summary: high=${high} medium=${medium}`);
if (high > 0) {
  console.error('Failing: one or more High ZAP findings');
  process.exit(1);
}
process.exit(0);