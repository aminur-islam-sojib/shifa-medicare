# Shifa Medicare Migration Tracker

Goal: Move backend from Next.js route handlers/actions to Express 5 (`server/`), then MongoDB → PostgreSQL (Drizzle + PostGIS). API behaviour and UI stay the same.

## Phase Checklist

- [x] **Phase 0**: Inventory and safety net (`MIGRATION.md` + Vitest HTTP tests against running app on test DB)
- [x] **Phase 1**: Server skeleton (`server/`, Express 5 + TS, Zod env, health, error handler, rate limit, NextAuth v4 cookie auth, `fallback` rewrite)
- [ ] **Phase 2**: Move modules (MongoDB)
  - [x] `blog` (`server/src/modules/blog/`, `GET /api/blogs`, `GET /api/blogs/:id`; `blogs.js` now calls Express via `server-api.ts`)
  - [x] `contact` (`server/src/modules/contact/`, `POST /api/contact`; deleted `src/app/api/contact/route.js`)
  - [x] `doctors` (`server/src/modules/doctors/`, `/api/doctors`, `/api/doctors/availability`, `/api/doctors/availability/check`, `/api/doctors/become-doctor`, `/api/doctors/:doctorId/availability`, `/api/slots/:doctorId`, `/api/doctor/profile`; deleted 6 Next routes; `schedule-management/page.jsx` uses `serverApiFetch`)
  - [x] `user/profile` (`server/src/modules/user/`, `/api/users/profile`, `/api/profile`; deleted 2 Next routes)
  - [x] `auth` (`server/src/modules/auth/`, `register`, `login`, `verify-email`, `forgot-password`, `reset-password`, `google-login` 410; deleted 6 Next routes; `/api/auth/[...nextauth]` stays in web)
  - [x] `appointment` (`server/src/modules/appointments/`, `/api/appointments*`; deleted 7 Next appointment routes; patient/doctor appointment pages now use `serverApiFetch`)
  - [x] `payment` (`server/src/modules/payment/`, `/api/payment/init`, `/api/payment/ipn`, `/api/payment/invoice/:tran_id`; deleted 3 Next payment routes; success pages use `serverApiFetch`)
  - [x] `video` (`server/src/modules/video/`, `/api/video/token`, `/api/video/no-show`, `/api/video/webhook`, `/api/video/demo`; deleted 4 Next video routes)
  - [x] `ambulance` (`server/src/modules/ambulance/`, `/api/ambulance/*`, `/api/admin/ambulance/*`; deleted 14 Next ambulance routes)
  - [x] `doctor reports` (`server/src/modules/doctor-reports/`, `/api/doctor/reports/*`; deleted 6 Next report routes)
  - [x] `admin` (`server/src/modules/admin/`, `/api/admin/*`; deleted Next admin API routes; admin dashboard actions now call Express)
- [ ] **Phase 3**: PostgreSQL schema design (Drizzle + PostGIS + ER diagram; stop for review)
- [ ] **Phase 4**: Idempotent Mongo → Postgres data copy script
- [ ] **Phase 5**: Swap queries to Drizzle (one module per session)
- [ ] **Phase 6**: Scheduled jobs, remove `mongodb` / `ObjectId`, cutover & rollback checklist

---

## API Routes Inventory (58 routes)

| Method | Path | Role / Auth | Collections | Callers |
| --- | --- | --- | --- | --- |
| `GET` | `/api/admin/ambulance/providers` | `admin` | `ambulanceProviders`, `ambulanceVehicles`, `ambulanceAvailability`, `users` | `AdminAmbulanceProvidersClient.tsx` |
| `POST` | `/api/admin/ambulance/providers/[id]/moderate` | `admin` | `ambulanceProviders`, `users` | `AdminAmbulanceProvidersClient.tsx` |
| `GET` | `/api/admin/analytics/overview` | `admin` | `appointments`, `doctors` | (none/external) |
| `GET` | `/api/admin/appointments` | `admin` | `appointments`, `adminAuditLogs` | (none/external) |
| `GET, POST` | `/api/admin/approve-doctor` | `admin` | `doctors`, `users` | (none/external) |
| `GET` | `/api/admin/settings/integrations-health` | `admin` | `adminSettings`, `adminAuditLogs`, `users` | `AdminSettingsPageShell.tsx` |
| `GET` | `/api/ambulance/bookings` | `patient`, `ambulance_provider`, `admin` | `ambulanceBookings`, `ambulanceProviders`, `ambulanceVehicles`, `users` | `PatientAmbulanceBookingClient.tsx`, `AmbulanceProviderDashboardClient.tsx` |
| `POST` | `/api/ambulance/bookings` | `patient` | `ambulanceBookings`, `ambulanceProviders`, `ambulanceAvailability`, `ambulanceVehicles`, `ambulanceDispatchEvents` | `PatientAmbulanceBookingClient.tsx`, `AmbulanceProviderDashboardClient.tsx` |
| `GET` | `/api/ambulance/bookings/[id]` | `patient`, `ambulance_provider`, `admin` (owner/assigned) | `ambulanceBookings`, `ambulanceProviders`, `ambulanceVehicles`, `ambulanceAvailability` | `PatientAmbulanceBookingClient.tsx`, `AmbulanceProviderDashboardClient.tsx` |
| `POST` | `/api/ambulance/bookings/[id]/accept` | `ambulance_provider` | `ambulanceBookings`, `ambulanceProviders`, `ambulanceAvailability`, `ambulanceDispatchEvents` | (none/external) |
| `POST` | `/api/ambulance/bookings/[id]/cancel` | `patient`, `admin` | `ambulanceBookings`, `ambulanceAvailability`, `ambulanceDispatchEvents` | (none/external) |
| `POST` | `/api/ambulance/bookings/[id]/reject` | `ambulance_provider` | `ambulanceBookings`, `ambulanceAvailability`, `ambulanceDispatchEvents` | (none/external) |
| `POST` | `/api/ambulance/bookings/[id]/status` | `ambulance_provider`, `admin` | `ambulanceBookings`, `ambulanceAvailability`, `ambulanceDispatchEvents` | `AmbulanceProviderDashboardClient.tsx` |
| `GET` | `/api/ambulance/bookings/[id]/tracking` | `patient`, `ambulance_provider`, `admin` | `ambulanceBookings`, `ambulanceAvailability`, `ambulanceLocationEvents` | `PatientAmbulanceBookingClient.tsx` |
| `POST` | `/api/ambulance/providers/apply` | `patient` | `ambulanceProviders`, `ambulanceVehicles`, `ambulanceAvailability` | `dashboard/provider/register/page.tsx` |
| `GET, PATCH` | `/api/ambulance/providers/me` | `ambulance_provider`, `patient` | `ambulanceProviders`, `ambulanceVehicles`, `ambulanceAvailability` | `dashboard/provider/register/page.tsx`, `AmbulanceProviderDashboardClient.tsx`, `useAmbulanceLocationTracking.ts` |
| `PATCH` | `/api/ambulance/providers/me/availability` | `ambulance_provider`, `patient` | `ambulanceProviders`, `ambulanceAvailability` | `AmbulanceProviderDashboardClient.tsx` |
| `POST` | `/api/ambulance/providers/me/location` | `ambulance_provider`, `patient` | `ambulanceProviders`, `ambulanceAvailability`, `ambulanceLocationEvents` | `useAmbulanceLocationTracking.ts` |
| `GET` | `/api/ambulance/search` | public | `ambulanceProviders`, `ambulanceAvailability`, `ambulanceVehicles` | `useNearbyAmbulances.ts` |
| `POST` | `/api/appointments` | authenticated (`patient`) | `appointments`, `counters`, `users`, `doctors`, `doctorAvailabilities` | `BookAppointmentModal.jsx`, `doctor-appointments.client.ts`, `doctor-appointment-detail.client.ts`, `DoctorDashboardClient.jsx`, `VideoMeetingLayout.jsx`, `implementation-plan/page.jsx` |
| `POST` | `/api/appointments/[id]/complete` | `doctor` (service check) | `appointments` | `doctor-appointments.client.ts`, `VideoMeetingLayout.jsx` |
| `POST` | `/api/appointments/[id]/follow-up` | `doctor` | `appointments`, `followUps`, `users` | `doctor-appointment-detail.client.ts` |
| `PATCH` | `/api/appointments/[id]/status` | authenticated (patient/doctor owner) | `appointments` | `DoctorConfirmButton.jsx`, `AppointmentCancelButton.jsx`, `doctor-appointments.client.ts` |
| `GET` | `/api/appointments/doctor` | `doctor` | `appointments`, `users`, `followUps` | `implementation-plan/page.jsx`, `doctor-appointment-detail.client.ts`, `doctor-appointments.client.ts`, `DoctorDashboardClient.jsx` |
| `GET` | `/api/appointments/doctor/[id]` | `doctor` | `appointments`, `users`, `followUps` | `implementation-plan/page.jsx`, `doctor-appointment-detail.client.ts`, `doctor-appointments.client.ts` |
| `GET` | `/api/appointments/doctor/patient/[patientId]/history` | `doctor` | `appointments`, `users`, `followUps` | `doctor-appointments.client.ts` |
| `*` | `/api/auth/[...nextauth]` | NextAuth (stays in web) | `users` | `forgot-password/page.tsx`, `register/page.tsx`, `ResetPasswordForm.tsx`, `twostep.tsx` |
| `POST` | `/api/auth/forgot-password` | public | `users` | `forgot-password/page.tsx` |
| `POST` | `/api/auth/google-login` | public | (none/legacy) | (none/external) |
| `POST` | `/api/auth/login` | public | `users` | (none/external) |
| `POST` | `/api/auth/register` | public | `users`, `emailVerifications` | `register/page.tsx` |
| `POST` | `/api/auth/reset-password` | public | `users` | `ResetPasswordForm.tsx` |
| `POST` | `/api/auth/verify-email` | public | `users`, `emailVerifications` | `twostep.tsx` |
| `POST` | `/api/chat` | public | none (Gemini) | `ShifaChatbot.tsx` |
| `POST` | `/api/contact` | public | `SupportTickets` | `ContactForm.jsx` |
| `GET, PATCH` | `/api/doctor/profile` | `doctor` | `doctors`, `users` | `doctor-profile.client.ts` |
| `GET` | `/api/doctor/reports/duration` | `doctor` | `appointments`, `users` | `doctor-reports.client.ts` |
| `GET` | `/api/doctor/reports/earnings` | `doctor` | `appointments`, `users` | `doctor-reports.client.ts` |
| `GET` | `/api/doctor/reports/overview` | `doctor` | `appointments`, `users` | `doctor-reports.client.ts` |
| `GET` | `/api/doctor/reports/status-distribution` | `doctor` | `appointments`, `users` | `doctor-reports.client.ts` |
| `GET` | `/api/doctor/reports/top-patients` | `doctor` | `appointments`, `users` | `doctor-reports.client.ts` |
| `GET` | `/api/doctor/reports/trends` | `doctor` | `appointments`, `users` | `doctor-reports.client.ts` |
| `GET` | `/api/doctors` | public | `doctors` | `be-doctor/page.tsx`, `implementation-plan/page.jsx`, `ScheduleManager.jsx`, `useDoctors.ts` |
| `PUT` | `/api/doctors/availability` | `doctor` (service check) | `doctorAvailabilities` | `implementation-plan/page.jsx`, `ScheduleManager.jsx` |
| `POST` | `/api/doctors/availability/check` | public/session | `appointments` | `ScheduleManager.jsx` |
| `POST` | `/api/doctors/become-doctor` | authenticated | `users`, `doctors`, `doctorAvailabilities` | `be-doctor/page.tsx` |
| `GET` | `/api/geocode/reverse` | public | none (external) | `PatientAmbulanceBookingClient.tsx` |
| `GET` | `/api/health` | public | `users` | (none/external) |
| `GET` | `/api/hospitals/nearby` | public | none (external) | `useNearbyHospitals.ts` |
| `POST` | `/api/payment/init` | authenticated (service check) | `appointments`, `users`, `doctors` | `demo/page.jsx`, `AppointmentPayNowButton.jsx` |
| `GET` | `/api/payment/invoice/[tran_id]` | authenticated (owner/admin) | `appointments`, `users`, `doctors` | `dashboard/payment/success/[tran_id]/page.tsx`, `public/payment/success/[tran_id]/page.tsx` |
| `POST` | `/api/payment/ipn` | public (SSLCommerz form POST) | `appointments`, `users`, `doctors` | `payment-init.service.js` |
| `GET, PATCH` | `/api/profile` | authenticated (`getServerSession`) | `users` | `dashboard/profile/page.jsx` |
| `GET` | `/api/slots/[doctorId]` | public | `doctorAvailabilities`, `appointments` | `implementation-plan/page.jsx`, `BookAppointmentModal.jsx` |
| `GET, PATCH` | `/api/users/profile` | `patient` | `users` | `dashboard/patient/my-profile/page.tsx`, `dashboard/patient/profile/page.tsx` |
| `GET, POST` | `/api/video/demo` | authenticated (`getServerSession`) | none (Stream) | `demo/video-call/page.jsx` |
| `POST` | `/api/video/no-show` | service check | `appointments` | (none/external) |
| `POST` | `/api/video/token` | authenticated (service check) | `appointments`, `users`, `doctors` | `VideoProvider.jsx`, `video-token-handler.service.ts` |
| `POST` | `/api/video/webhook` | Stream webhook (raw body signature) | `appointments` | (none/external) |

---

## Server Actions Inventory (8 files)

| File | Exported Functions | Role | Collections | Callers |
| --- | --- | --- | --- | --- |
| `src/modules/admin/services/appointments-admin.action.ts` | `getAllAppointmentsAction`, `runAppointmentAction`, `runBulkAppointmentAction`, `getAppointmentAuditTrailAction`, `cascadeCancelFutureAppointmentsForActor` | `admin` | `appointments`, `adminAuditLogs` | `dashboard/admin/appointments/page.tsx`, `api/admin/appointments/route.ts`, `patients-admin.action.ts`, `doctor-approval.action.ts` |
| `src/modules/admin/services/patients-admin.action.ts` | `getAllPatientsAction`, `moderatePatientAction`, `bulkModeratePatientsAction`, `getPatientAuditTrailAction` | `admin` | `adminAuditLogs`, `users`, `appointments` | `dashboard/admin/patients/page.tsx`, `profile-admin.action.ts`, `reports-admin.action.ts` |
| `src/modules/admin/services/profile-admin.action.ts` | `getAdminProfileAction`, `updateAdminProfileAction`, `getAdminSecurityActivityAction`, `getAdminSessionsAction`, `revokeSessionAction`, `changeAdminPasswordAction`, `updateAdminMfaAction`, `runAdminQuickModerationAction` | `admin` | `adminAuditLogs`, `users`, `doctors` | `AdminProfilePageShell.tsx` |
| `src/modules/admin/services/reports-admin.action.ts` | `getAdminReportsDashboardAction`, `runReportsModerationAction` | `admin` | `users`, `doctors` | `dashboard/admin/reports/page.tsx`, `AdminReportsClient.tsx` |
| `src/modules/admin/services/settings-admin.action.ts` | `getAdminSettingsSnapshotAction`, `updateFeatureFlagsAction`, `updateModerationPolicyAction`, `updateSecurityPrivacyAction`, `getAdminIntegrationsHealthAction` | `admin` | `adminSettings`, `adminAuditLogs`, `users` | `api/admin/settings/integrations-health/route.ts`, `AdminSettingsPageShell.tsx` |
| `src/modules/appointment/my-appointments.doctor.js` | `getDoctorAppointmentsWithDetails`, `getConfirmedDoctorAppointments` | (none/legacy) | `appointments` | (none) |
| `src/modules/auth/doctor-approval.action.ts` | `approveDoctorAction`, `rejectDoctorAction`, `getPendingDoctorsAction`, `getAllDoctorsAction`, `moderateDoctorAction`, `bulkModerateDoctorsAction`, `getDoctorAuditTrailAction` | `admin` | `adminAuditLogs`, `doctors`, `users`, `doctorAvailabilities` | `dashboard/admin/doctor-approvals/page.tsx`, `dashboard/admin/doctors/page.tsx`, `profile-admin.action.ts`, `reports-admin.action.ts` |
| `src/modules/blog/blogs.js` | `getBlogs`, `getBlogById` | public | `blogs` | `blogs/page.jsx`, `blogs/[id]/page.jsx`, `BlogCard.jsx`, `BlogSection.jsx`, `RightDrawer.jsx`, `Navlinks.jsx` |

---

## Pages Importing Services or DB Code

| Page | Direct Imports |
| --- | --- |
| `src/app/(protected)/dashboard/admin/appointments/page.tsx` | `@/modules/admin/services/appointments-admin.action` |
| `src/app/(protected)/dashboard/admin/doctor-approvals/page.tsx` | `@/modules/auth/doctor-approval.action` |
| `src/app/(protected)/dashboard/admin/doctors/page.tsx` | `@/modules/auth/doctor-approval.action` |
| `src/app/(protected)/dashboard/admin/page.tsx` | `@/modules/admin/analytics/analytics.service` |
| `src/app/(protected)/dashboard/admin/patients/page.tsx` | `@/modules/admin/services/patients-admin.action` |
| `src/app/(protected)/dashboard/admin/reports/page.tsx` | `@/modules/admin/services/reports-admin.action` |
| `src/app/(protected)/dashboard/doctor/patients/page.tsx` | `@/modules/patient/patients.doctor.service` |
| `src/app/(protected)/dashboard/doctor/schedule-management/page.jsx` | `@/infrastructure/db/dbConnect`, `mongodb` |
| `src/app/(protected)/dashboard/patient/appointments/[id]/page.jsx` | `@/modules/appointment/appointments.patient.service` |
| `src/app/(protected)/dashboard/patient/appointments/page.jsx` | `@/modules/appointment/appointments.patient.service` |
| `src/app/(protected)/dashboard/patient/medical-history/page.jsx` | `@/modules/appointment/appointments.patient.service` |
| `src/app/(protected)/dashboard/patient/page.jsx` | `@/modules/appointment/appointments.patient.service` |
| `src/app/(protected)/dashboard/payment/success/[tran_id]/page.tsx` | `@/modules/payment/payment.service` |
| `src/app/(public)/blogs/[id]/page.jsx` | `@/modules/blog/blogs` |
| `src/app/(public)/blogs/page.jsx` | `@/modules/blog/blogs` |
| `src/app/(public)/payment/success/[tran_id]/page.tsx` | `@/modules/payment/payment.service` |

*(Layouts/pages importing only `@/infrastructure/auth/auth.config`, `imageUpload`, `utils`, or `useDoctors` are not DB/service imports.)*

---

## Known Bugs & Observations (Phase 0 — Reported, NOT Fixed)

1. **Double-booking race condition (`create-appointment.service.js` + `dbIndexes.ts`)**: `appointments` has NO unique partial index on `{ doctor, dateKey, timeSlot }` for occupying statuses (`dbIndexes.ts` only has a non-unique index on `{ doctor, dateKey, timeSlot, status }`). The `findOne` → `insertOne` check allows parallel requests to book the same slot twice, even though `err.code === 11000` is caught.
2. **Malformed auditTrail update on payment IPN (`payment.service.ts:236`)**: `updatePayload.$push.auditTrail.$push = { ... }` nests `$push` as a literal property inside the pushed object instead of using `$each` to append a second audit entry.
3. **Auto-expiry inside booking request (`create-appointment.service.js:124`)**: `updateMany` for expiring 15-minute unpaid `PendingPayment` appointments runs synchronously on every `POST /api/appointments`. (To be moved to a scheduled job in Phase 6.)
4. **Inconsistent status casing check (`appointment-status.service.js:97`)**: Checks `if (newStatus === "Cancelled")` instead of `normalizedNewStatus`.
5. **Cancellation window only applies to non-patient (`appointment-status.service.js:98`)**: The 1-hour cancellation cutoff is inside `if (!isPatientOwner)`, so doctors are blocked within 1 hour while patients are not.
6. **Dual `bcrypt` and `bcryptjs` dependencies (`auth-api.service.ts`)**: `handleRegisterRequest`/`handleLoginRequest` use `bcryptjs`, while `handleResetPasswordRequest` uses native `bcrypt`.
7. **Status route count**: `src/app/api/auth/[...nextauth]/route.jsx` stays in web; all other 57 API routes are candidates for `server/`.
8. **Unused/legacy server action**: `src/modules/appointment/my-appointments.doctor.js` has no callers in `src/`.
9. **Baseline status-check order (`appointment-status.service.js`)**: `canTransition("PendingPayment", "Confirmed")` rejects with `400 "Invalid status transition"` before the `isPaymentCompleted` check runs.

## Phase 0 Test Results (`tests/phase0/safety-net.test.ts`)

- Run against `next dev` (`127.0.0.1:3099`) + ephemeral `mongo:8` (`shifa_test` on `127.0.0.1:27018`).
- **17/17 passed** (2.52s):
  - Auth: register duplicate `400`, invalid payload `400`, login valid `200`, wrong password `401`.
  - Appointments: unauth `401`, book valid slot `200` (`SHF-YYYYMMDD-NNNNN`), sequential dup `409`, parallel same-slot `[200, 409]` on this run (no unique partial index in MongoDB, race still possible).
  - Payment IPN: missing params `400`, invalid `val_id` `402` (gateway validation failed).
  - Appointment status: unauth `401`, wrong user `403`, doctor confirm unpaid `PendingPayment` → `400 "Invalid status transition"`, patient cancel `200`.
  - Ambulance: search returns seeded `idle` provider `200`, booking unauth `401`, create booking `201`, provider accept `200`.
