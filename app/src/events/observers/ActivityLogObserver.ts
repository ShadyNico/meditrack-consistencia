import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { DomainEvent, EventObserver, PrescriptionRegisteredPayload } from '../../contracts/events';

/** Observer 3: activity log in a JSON Lines file. */
export class ActivityLogObserver implements EventObserver {
  readonly name = 'ActivityLogObserver';

  constructor(private readonly filePath: string) {}

  interestedIn(): boolean {
    return true; // records every event
  }

  async update(event: DomainEvent): Promise<string> {
    const p = event.payload as PrescriptionRegisteredPayload;
    const line = JSON.stringify({
      at: event.occurredAt,
      event: event.type,
      prescriptionId: p.prescriptionId,
      appointmentId: p.appointmentId,
      by: p.createdBy,
    });
    await mkdir(dirname(this.filePath), { recursive: true });
    await appendFile(this.filePath, line + '\n', 'utf8');
    return `Activity written to ${this.filePath}`;
  }

  async tail(lines = 30): Promise<unknown[]> {
    try {
      const content = await readFile(this.filePath, 'utf8');
      return content
        .trim()
        .split('\n')
        .filter(Boolean)
        .slice(-lines)
        .reverse()
        .map((l) => JSON.parse(l));
    } catch {
      return [];
    }
  }
}
