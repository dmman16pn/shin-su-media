CREATE TABLE IF NOT EXISTS members(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, phone text NOT NULL UNIQUE,
 role text NOT NULL DEFAULT 'staff' CHECK(role in ('admin','staff')),
 password_hash text NOT NULL, enabled boolean NOT NULL DEFAULT true, version int NOT NULL DEFAULT 1,
 created timestamptz DEFAULT now(), last_login timestamptz, learned timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS one_admin ON members(role) WHERE role='admin';
CREATE TABLE IF NOT EXISTS sessions(
 digest text PRIMARY KEY, owner uuid NOT NULL REFERENCES members ON DELETE CASCADE,
 expires timestamptz NOT NULL, issued timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS owner_session ON sessions(owner);
CREATE TABLE IF NOT EXISTS threads(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner uuid NOT NULL REFERENCES members ON DELETE CASCADE,
 title text NOT NULL, readonly boolean NOT NULL, updated timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS owner_threads ON threads(owner,updated DESC);
CREATE TABLE IF NOT EXISTS turns(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),thread uuid NOT NULL REFERENCES threads ON DELETE CASCADE,
 started timestamptz DEFAULT now(), finished timestamptz, prompt text NOT NULL, reply text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'running', rating int NOT NULL DEFAULT 0, note text NOT NULL DEFAULT '',
 applied jsonb NOT NULL DEFAULT '[]', result_code int, bytes int
);
CREATE INDEX IF NOT EXISTS thread_turns ON turns(thread,started);
CREATE UNIQUE INDEX IF NOT EXISTS running_turn ON turns(thread) WHERE status='running';
CREATE TABLE IF NOT EXISTS media(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),turn uuid NOT NULL REFERENCES turns ON DELETE CASCADE,
 filename text NOT NULL, content bytea NOT NULL, uploaded boolean NOT NULL
);
CREATE INDEX IF NOT EXISTS media_turn ON media(turn);
CREATE TABLE IF NOT EXISTS lessons(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner uuid NOT NULL REFERENCES members ON DELETE CASCADE,
 source uuid NOT NULL REFERENCES turns ON DELETE CASCADE, rule text NOT NULL, norm text NOT NULL,
 enabled boolean DEFAULT true NOT NULL, updated timestamptz DEFAULT now(),UNIQUE(owner,norm)
);
CREATE TABLE IF NOT EXISTS lesson_backups(
 owner uuid PRIMARY KEY REFERENCES members ON DELETE CASCADE, previous jsonb NOT NULL, created timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS audit(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor uuid REFERENCES members ON DELETE SET NULL, target uuid,
 action text NOT NULL, result text NOT NULL, created timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS alerts(
 stage text PRIMARY KEY, consecutive int NOT NULL DEFAULT 0, last_error timestamptz, unseen boolean NOT NULL DEFAULT false
);

-- 2.1: NULL on historic turns means the release did not record a model.
ALTER TABLE members ADD COLUMN IF NOT EXISTS preferred_model text NOT NULL DEFAULT 'auto';
ALTER TABLE turns ADD COLUMN IF NOT EXISTS model_choice text;
ALTER TABLE turns ADD COLUMN IF NOT EXISTS model_label text;
ALTER TABLE turns ADD COLUMN IF NOT EXISTS reported_model text;

-- 2.2: don't infer a level retroactively for turns that predate the selector.
ALTER TABLE members ADD COLUMN IF NOT EXISTS preferred_effort text;
ALTER TABLE turns ADD COLUMN IF NOT EXISTS effort_choice text;
ALTER TABLE turns ADD COLUMN IF NOT EXISTS reported_effort text;

-- 3.0: the reference media is temporary. Only a recipe and its fingerprint survive.
CREATE TABLE IF NOT EXISTS studio_styles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner uuid NOT NULL REFERENCES members ON DELETE CASCADE,
 name text NOT NULL, fingerprint text NOT NULL, dna jsonb NOT NULL, version integer NOT NULL,
 evidence jsonb NOT NULL, created timestamptz NOT NULL DEFAULT now(), UNIQUE(owner,fingerprint)
);
CREATE UNIQUE INDEX IF NOT EXISTS studio_name ON studio_styles(owner,lower(name));
CREATE TABLE IF NOT EXISTS studio_jobs (
 id uuid PRIMARY KEY, owner uuid NOT NULL REFERENCES members ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('learn','edit')), style_id uuid REFERENCES studio_styles,
 title text NOT NULL, note text NOT NULL DEFAULT '', beauty integer, protect boolean NOT NULL DEFAULT false,
 fingerprint text, stage text NOT NULL, status text NOT NULL DEFAULT 'running', reused boolean NOT NULL DEFAULT false,
 created timestamptz NOT NULL DEFAULT now(), finished timestamptz, proof jsonb, result_bytes bigint, qa jsonb,
 rating integer NOT NULL DEFAULT 0, feedback text NOT NULL DEFAULT '', applied jsonb NOT NULL DEFAULT '[]',
 removed boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS studio_jobs_owner ON studio_jobs(owner,created DESC);
CREATE INDEX IF NOT EXISTS studio_active_by_owner ON studio_jobs(owner) WHERE status='running';
DROP INDEX IF EXISTS studio_active;
ALTER TABLE lessons ALTER COLUMN source DROP NOT NULL;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS video_source uuid REFERENCES studio_jobs ON DELETE CASCADE;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS style_id uuid REFERENCES studio_styles ON DELETE CASCADE;

-- Shared editing defaults. Each save appends a snapshot, never edits one in place.
CREATE TABLE IF NOT EXISTS studio_prompt_versions (
 version integer PRIMARY KEY CHECK(version>0), id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 parts jsonb NOT NULL, changed text[] NOT NULL, restored_from integer,
 author uuid REFERENCES members ON DELETE SET NULL, created timestamptz NOT NULL DEFAULT now()
);

-- 4.3: Keep original ownership for moderation. Each viewer has one independent vote.
CREATE INDEX IF NOT EXISTS studio_sample_shared ON studio_styles(fingerprint);
CREATE INDEX IF NOT EXISTS studio_recent_shared ON studio_jobs(created DESC) WHERE NOT removed;
CREATE TABLE IF NOT EXISTS studio_reviews(
 job uuid NOT NULL REFERENCES studio_jobs ON DELETE CASCADE,
 author uuid NOT NULL REFERENCES members ON DELETE CASCADE,
 rating int NOT NULL CHECK(rating IN(-1,1)), feedback text NOT NULL DEFAULT '',
 updated timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(job,author)
);
INSERT INTO studio_reviews(job,author,rating,feedback,updated)
 SELECT id,owner,rating,feedback,coalesce(finished,created) FROM studio_jobs
 WHERE rating IN (-1,1) AND NOT removed ON CONFLICT(job,author) DO NOTHING;

-- 5.0. Shared voice library. Only the owner and admin may remove an entry.
CREATE TABLE IF NOT EXISTS studio_voices(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner uuid NOT NULL REFERENCES members ON DELETE CASCADE,
 created timestamptz NOT NULL DEFAULT now(), finished timestamptz,
 title text NOT NULL,script text NOT NULL,speed real NOT NULL,convert boolean NOT NULL,
 status text NOT NULL DEFAULT 'running',stage text NOT NULL DEFAULT 'Đang chờ tạo giọng',
 report jsonb,removed boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS studio_one_voice_by_owner ON studio_voices(owner) WHERE status='running';
DROP INDEX IF EXISTS studio_one_voice;
CREATE TABLE IF NOT EXISTS studio_voice_reviews(
 voice uuid REFERENCES studio_voices ON DELETE CASCADE, author uuid REFERENCES members ON DELETE CASCADE,
 rating int NOT NULL CHECK(rating IN(-1,1)), feedback text NOT NULL,receipt text NOT NULL,updated timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(voice,author)
);

-- Only successful style learning retains a shared preview. Raw inputs remain temporary.
ALTER TABLE studio_styles ADD COLUMN IF NOT EXISTS sample_key uuid;
ALTER TABLE studio_styles ADD COLUMN IF NOT EXISTS sample_url text;

CREATE TABLE IF NOT EXISTS voice_profiles(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner uuid NOT NULL REFERENCES members ON DELETE CASCADE,
 name text NOT NULL, created timestamptz NOT NULL DEFAULT now(), state text NOT NULL DEFAULT 'running',
 info jsonb NOT NULL DEFAULT '{}', UNIQUE(owner,name)
);
CREATE INDEX IF NOT EXISTS encoding_voice_by_owner ON voice_profiles(owner) WHERE state='running';
DROP INDEX IF EXISTS encoding_voice;

-- OAuth grants are stored outside the web root. One independent link per account.
CREATE TABLE IF NOT EXISTS drive_sources(
 id text PRIMARY KEY,owner uuid NOT NULL REFERENCES members ON DELETE CASCADE,
 folder text NOT NULL, resource_key text NOT NULL DEFAULT '',name text NOT NULL,note text NOT NULL,
 enabled boolean NOT NULL DEFAULT true,removed boolean NOT NULL DEFAULT false,
 scan timestamptz, failed boolean DEFAULT false, report jsonb NOT NULL DEFAULT '{}',
 UNIQUE(owner,folder)
);
CREATE TABLE IF NOT EXISTS drive_imports(
 source text NOT NULL REFERENCES drive_sources ON DELETE CASCADE, fingerprint text NOT NULL,
 name text NOT NULL, state text NOT NULL,updated timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(source,fingerprint)
);
CREATE TABLE IF NOT EXISTS drive_clips(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fingerprint text NOT NULL,
 n int NOT NULL, meta jsonb NOT NULL, UNIQUE(fingerprint,n)
);
