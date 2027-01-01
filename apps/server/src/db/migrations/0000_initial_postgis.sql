-- Shifa Medicare Phase 3 Initial PostgreSQL + PostGIS Schema
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "postgis";

CREATE SEQUENCE IF NOT EXISTS appointment_seq START 1;

DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('patient', 'doctor', 'admin', 'ambulance_provider');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE auth_provider AS ENUM ('credentials', 'google');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE account_status AS ENUM ('active', 'inactive', 'suspended', 'banned');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE approval_status AS ENUM ('pending', 'approved', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE appointment_status AS ENUM ('pending_payment', 'approved', 'confirmed', 'in_progress', 'completed', 'cancelled', 'no_show', 'expired');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE consultation_type AS ENUM ('video', 'in_person');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE payment_status AS ENUM ('unpaid', 'paid', 'refunded');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE payment_record_status AS ENUM ('pending', 'completed', 'failed', 'refunded');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE follow_up_priority AS ENUM ('routine', 'important', 'urgent');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE vehicle_status AS ENUM ('active', 'inactive', 'maintenance');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE dispatch_status AS ENUM ('offline', 'idle', 'dispatched', 'busy');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE ambulance_booking_status AS ENUM ('requested', 'accepted', 'en_route', 'arrived', 'completed', 'rejected', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE audit_entity_type AS ENUM ('patient', 'doctor', 'appointment', 'ambulance_provider', 'settings');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE ticket_status AS ENUM ('open', 'in_progress', 'resolved', 'closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mongo_id text UNIQUE,
  full_name text,
  email text NOT NULL UNIQUE,
  password_hash text,
  role user_role NOT NULL DEFAULT 'patient',
  provider auth_provider NOT NULL DEFAULT 'credentials',
  status account_status NOT NULL DEFAULT 'active',
  is_verified boolean NOT NULL DEFAULT false,
  profile_completed boolean NOT NULL DEFAULT false,
  phone text,
  gender text,
  age integer,
  address_street text,
  address_city text,
  address_country text,
  address_zip_code text,
  profile_image text,
  mfa_enabled boolean NOT NULL DEFAULT false,
  preferences jsonb,
  moderation jsonb,
  login_attempts integer NOT NULL DEFAULT 0,
  lock_until timestamptz,
  reset_password_token_hash text,
  reset_password_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS users_role_status_idx ON users (role, status);

CREATE TABLE IF NOT EXISTS email_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  otp_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_verifications_user_idx ON email_verifications (user_id, created_at);

CREATE TABLE IF NOT EXISTS doctors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mongo_id text UNIQUE,
  user_id uuid UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  full_name text NOT NULL,
  email text NOT NULL UNIQUE,
  phone text,
  gender text,
  age integer,
  address jsonb,
  profile_image text,
  specialization text NOT NULL,
  license_number text,
  experience_years integer,
  rating numeric(3, 2) DEFAULT 0.00,
  consultation_fee numeric(10, 2) NOT NULL DEFAULT 500.00,
  approval_status approval_status NOT NULL DEFAULT 'pending',
  status account_status NOT NULL DEFAULT 'active',
  is_verified boolean NOT NULL DEFAULT false,
  moderation jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS doctors_specialization_rating_idx ON doctors (specialization, rating);
CREATE INDEX IF NOT EXISTS doctors_approval_status_idx ON doctors (approval_status, status);

CREATE TABLE IF NOT EXISTS doctor_availabilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mongo_id text UNIQUE,
  doctor_id uuid NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  day_of_week smallint NOT NULL,
  start_time text NOT NULL,
  end_time text NOT NULL,
  slot_duration_min smallint NOT NULL DEFAULT 30,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT doctor_availabilities_day_range_chk CHECK (day_of_week >= 0 AND day_of_week <= 6)
);
CREATE UNIQUE INDEX IF NOT EXISTS doctor_availabilities_doctor_day_uidx ON doctor_availabilities (doctor_id, day_of_week);

CREATE TABLE IF NOT EXISTS appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mongo_id text UNIQUE,
  appointment_code text NOT NULL UNIQUE,
  patient_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  doctor_id uuid NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
  appointment_date timestamptz NOT NULL,
  date_key date NOT NULL,
  time_slot text NOT NULL,
  status appointment_status NOT NULL DEFAULT 'pending_payment',
  consultation_type consultation_type NOT NULL DEFAULT 'video',
  symptoms text NOT NULL DEFAULT '',
  payment_status payment_status NOT NULL DEFAULT 'unpaid',
  consultation_summary jsonb,
  video_provider text NOT NULL DEFAULT 'stream',
  video_call_id text,
  video_meeting_link text,
  video_join_from timestamptz,
  video_join_until timestamptz,
  video_started_at timestamptz,
  video_ended_at timestamptz,
  video_duration_seconds integer,
  video_recording_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Database-level double-booking protection
CREATE UNIQUE INDEX IF NOT EXISTS appointments_active_slot_uidx
  ON appointments (doctor_id, date_key, time_slot)
  WHERE status IN ('pending_payment', 'approved', 'confirmed', 'in_progress');
CREATE INDEX IF NOT EXISTS appointments_patient_date_idx ON appointments (patient_id, appointment_date);
CREATE INDEX IF NOT EXISTS appointments_doctor_date_idx ON appointments (doctor_id, appointment_date);
CREATE INDEX IF NOT EXISTS appointments_status_created_idx ON appointments (status, created_at);

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mongo_id text UNIQUE,
  appointment_id uuid NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
  transaction_id text NOT NULL UNIQUE,
  gateway text NOT NULL DEFAULT 'sslcommerz',
  status payment_record_status NOT NULL DEFAULT 'pending',
  amount numeric(10, 2) NOT NULL,
  currency text NOT NULL DEFAULT 'BDT',
  doctor_rate numeric(5, 4) NOT NULL DEFAULT 0.8000,
  platform_rate numeric(5, 4) NOT NULL DEFAULT 0.2000,
  doctor_amount numeric(10, 2) NOT NULL,
  platform_amount numeric(10, 2) NOT NULL,
  val_id text,
  gateway_status text,
  customer_snapshot jsonb,
  initiated_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payments_status_completed_idx ON payments (status, completed_at);

CREATE TABLE IF NOT EXISTS appointment_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  action text NOT NULL,
  performed_by text NOT NULL,
  from_status text,
  to_status text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS appointment_audit_logs_appt_created_idx ON appointment_audit_logs (appointment_id, created_at);

CREATE TABLE IF NOT EXISTS follow_ups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mongo_id text UNIQUE,
  appointment_id uuid NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  doctor_id uuid NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  instructions text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  priority follow_up_priority NOT NULL DEFAULT 'routine',
  next_visit_at timestamptz,
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS follow_ups_appointment_idx ON follow_ups (appointment_id, created_at);
CREATE INDEX IF NOT EXISTS follow_ups_doctor_idx ON follow_ups (doctor_id, created_at);
CREATE INDEX IF NOT EXISTS follow_ups_patient_idx ON follow_ups (patient_id, created_at);

CREATE TABLE IF NOT EXISTS ambulance_providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mongo_id text UNIQUE,
  user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  organization_type text NOT NULL,
  approval_status approval_status NOT NULL DEFAULT 'pending',
  verification jsonb,
  contact jsonb,
  service_area jsonb,
  base_location geography(Point, 4326) NOT NULL,
  documents jsonb,
  moderation jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ambulance_providers_base_loc_gist_idx ON ambulance_providers USING GIST (base_location);
CREATE INDEX IF NOT EXISTS ambulance_providers_approval_idx ON ambulance_providers (approval_status);

CREATE TABLE IF NOT EXISTS ambulance_vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mongo_id text UNIQUE,
  provider_id uuid NOT NULL REFERENCES ambulance_providers(id) ON DELETE CASCADE,
  vehicle_number text NOT NULL UNIQUE,
  vehicle_type text NOT NULL,
  capabilities text[] NOT NULL DEFAULT '{}',
  driver jsonb,
  equipment jsonb,
  status vehicle_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ambulance_vehicles_provider_status_idx ON ambulance_vehicles (provider_id, status);

CREATE TABLE IF NOT EXISTS ambulance_availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL UNIQUE REFERENCES ambulance_providers(id) ON DELETE CASCADE,
  vehicle_id uuid REFERENCES ambulance_vehicles(id) ON DELETE SET NULL,
  is_online boolean NOT NULL DEFAULT false,
  dispatch_status dispatch_status NOT NULL DEFAULT 'offline',
  current_location geography(Point, 4326),
  last_location_at timestamptz,
  heading double precision,
  speed_kph double precision,
  accuracy_meters double precision,
  heartbeat_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ambulance_availability_loc_gist_idx ON ambulance_availability USING GIST (current_location);
CREATE INDEX IF NOT EXISTS ambulance_availability_online_status_idx ON ambulance_availability (is_online, dispatch_status);

CREATE TABLE IF NOT EXISTS ambulance_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mongo_id text UNIQUE,
  patient_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  assigned_provider_id uuid REFERENCES ambulance_providers(id) ON DELETE SET NULL,
  assigned_vehicle_id uuid REFERENCES ambulance_vehicles(id) ON DELETE SET NULL,
  status ambulance_booking_status NOT NULL DEFAULT 'requested',
  pickup_location geography(Point, 4326) NOT NULL,
  pickup_address text,
  destination_location geography(Point, 4326),
  destination_address text,
  last_provider_location geography(Point, 4326),
  last_location_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ambulance_bookings_patient_created_idx ON ambulance_bookings (patient_id, created_at);
CREATE INDEX IF NOT EXISTS ambulance_bookings_provider_status_idx ON ambulance_bookings (assigned_provider_id, status);

CREATE TABLE IF NOT EXISTS ambulance_dispatch_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES ambulance_bookings(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  from_status text,
  to_status text,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ambulance_dispatch_events_booking_idx ON ambulance_dispatch_events (booking_id, created_at);

CREATE TABLE IF NOT EXISTS ambulance_location_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES ambulance_providers(id) ON DELETE CASCADE,
  vehicle_id uuid REFERENCES ambulance_vehicles(id) ON DELETE SET NULL,
  booking_id uuid REFERENCES ambulance_bookings(id) ON DELETE SET NULL,
  location geography(Point, 4326) NOT NULL,
  source text NOT NULL DEFAULT 'gps',
  accuracy_meters double precision,
  captured_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS ambulance_location_events_booking_idx ON ambulance_location_events (booking_id, captured_at);
CREATE INDEX IF NOT EXISTS ambulance_location_events_expires_idx ON ambulance_location_events (expires_at);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mongo_id text UNIQUE,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  entity_type audit_entity_type NOT NULL,
  entity_id uuid NOT NULL,
  action text NOT NULL,
  reason text,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_audit_logs_entity_idx ON admin_audit_logs (entity_type, entity_id, created_at);
CREATE INDEX IF NOT EXISTS admin_audit_logs_actor_idx ON admin_audit_logs (actor_id, created_at);

CREATE TABLE IF NOT EXISTS admin_settings (
  key text PRIMARY KEY DEFAULT 'platform',
  version integer NOT NULL DEFAULT 1,
  feature_flags jsonb NOT NULL DEFAULT '{}'::jsonb,
  moderation_policy jsonb NOT NULL DEFAULT '{}'::jsonb,
  security_privacy jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS blogs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mongo_id text UNIQUE,
  title text NOT NULL,
  slug text UNIQUE,
  summary text,
  content text NOT NULL,
  author text,
  category text,
  cover_image text,
  tags text[] NOT NULL DEFAULT '{}',
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS blogs_published_at_idx ON blogs (published_at);
CREATE INDEX IF NOT EXISTS blogs_category_idx ON blogs (category);

CREATE TABLE IF NOT EXISTS support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mongo_id text UNIQUE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  name text NOT NULL,
  email text NOT NULL,
  subject text,
  message text NOT NULL,
  status ticket_status NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_tickets_status_created_idx ON support_tickets (status, created_at);
