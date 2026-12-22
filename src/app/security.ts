import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import type { Finding, Severity } from './bridge';
import { Icon } from './icon';
import { SecurityState } from './security-state';

const LABELS: Record<Severity, string> = { critical: 'Critique', high: 'Élevée', moderate: 'Moyenne', low: 'Faible' };

/** Une carte par bibliothèque : `tar` peut à lui seul cumuler vingt alertes. */
export function byLibrary(findings: Finding[]) {
  const groups = new Map<string, { key: string; name: string; version: string; findings: Finding[] }>();
  for (const f of findings) {
    const key = `${f.name}@${f.version}`;
    const group = groups.get(key) ?? { key, name: f.name, version: f.version, findings: [] };
    group.findings.push(f);
    groups.set(key, group);
  }
  return [...groups.values()];
}

@Component({
  selector: 'app-security',
  imports: [Icon, DatePipe, DecimalPipe, NgTemplateOutlet],
  templateUrl: './security.html',
  styleUrl: './security.css',
})
export class SecurityPanel {
  protected readonly security = inject(SecurityState);
  protected readonly label = (severity: Severity): string => LABELS[severity];
  protected readonly app = computed(() => byLibrary(this.security.appFindings()));
  protected readonly tools = computed(() => byLibrary(this.security.toolFindings()));
}
