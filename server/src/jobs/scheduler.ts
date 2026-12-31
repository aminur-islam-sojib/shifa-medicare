import { and, eq, lt } from "drizzle-orm";
import { getPg } from "../db/postgres.js";
import {
  ambulanceLocationEvents,
  appointmentAuditLogs,
  appointments,
} from "../db/schema/index.js";
import { markNoShowAppointments } from "../modules/video/video.service.js";

const PENDING_EXPIRY_MS = 15 * 60 * 1000;
const EXPIRE_PENDING_INTERVAL_MS = 60 * 1000;
const NO_SHOW_INTERVAL_MS = 5 * 60 * 1000;
const LOCATION_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

export async function expireAllPendingAppointments(now = new Date()) {
  const db = getPg();
  const cutoff = new Date(now.getTime() - PENDING_EXPIRY_MS);

  return db.transaction(async (tx) => {
    const expired = await tx
      .update(appointments)
      .set({ status: "expired", updatedAt: now })
      .where(
        and(
          eq(appointments.status, "pending_payment"),
          eq(appointments.paymentStatus, "unpaid"),
          lt(appointments.createdAt, cutoff),
        ),
      )
      .returning({ id: appointments.id });

    if (expired.length > 0) {
      await tx.insert(appointmentAuditLogs).values(
        expired.map((row) => ({
          appointmentId: row.id,
          action: "Auto Expired",
          performedBy: "System",
          fromStatus: "pending_payment",
          toStatus: "expired",
          createdAt: now,
        })),
      );
    }

    return expired.length;
  });
}

export async function cleanupExpiredLocationEvents(now = new Date()) {
  const db = getPg();
  const deleted = await db
    .delete(ambulanceLocationEvents)
    .where(lt(ambulanceLocationEvents.expiresAt, now))
    .returning({ id: ambulanceLocationEvents.id });
  return deleted.length;
}

export interface BackgroundJobsHandle {
  stop: () => void;
}

function scheduleJob(
  name: string,
  intervalMs: number,
  fn: () => Promise<unknown>,
): NodeJS.Timeout {
  let running = false;

  const timer = setInterval(() => {
    if (running) return;
    running = true;
    fn()
      .catch((error) => {
        console.error(`[jobs:${name}] failed:`, error);
      })
      .finally(() => {
        running = false;
      });
  }, intervalMs);

  timer.unref();
  return timer;
}

export function startBackgroundJobs(): BackgroundJobsHandle {
  const timers = [
    scheduleJob(
      "expire-pending-appointments",
      EXPIRE_PENDING_INTERVAL_MS,
      expireAllPendingAppointments,
    ),
    scheduleJob("video-no-shows", NO_SHOW_INTERVAL_MS, () =>
      markNoShowAppointments(new Date()),
    ),
    scheduleJob(
      "cleanup-location-events",
      LOCATION_CLEANUP_INTERVAL_MS,
      cleanupExpiredLocationEvents,
    ),
  ];

  console.log("[shifa-server] background jobs started");

  return {
    stop() {
      for (const timer of timers) {
        clearInterval(timer);
      }
    },
  };
}
