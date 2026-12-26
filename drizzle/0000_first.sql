CREATE TYPE "public"."answer_source" AS ENUM('fixture', 'fixture_default', 'live', 'person');--> statement-breakpoint
CREATE TYPE "public"."band" AS ENUM('hot', 'warm', 'cold', 'spam');--> statement-breakpoint
CREATE TYPE "public"."draft_status" AS ENUM('awaiting_approval', 'blocked', 'sending', 'sent', 'discarded');--> statement-breakpoint
CREATE TYPE "public"."email_kind" AS ENUM('ack', 'reply', 'owner_alert');--> statement-breakpoint
CREATE TYPE "public"."email_status" AS ENUM('outbox', 'sending', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."lead_status" AS ENUM('received', 'processing', 'awaiting_approval', 'replied', 'needs_attention', 'spam', 'closed');--> statement-breakpoint
CREATE TYPE "public"."resolution" AS ENUM('ran_again', 'dismissed');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('running', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."run_trigger" AS ENUM('submit', 'rerun', 'approve');--> statement-breakpoint
CREATE TYPE "public"."service" AS ENUM('anthropic', 'ai_fixture', 'hubspot', 'gohighlevel', 'resend', 'outbox', 'slack');--> statement-breakpoint
CREATE TYPE "public"."step_name" AS ENUM('ack_email', 'score', 'crm_sync', 'draft_reply', 'notify_owner', 'send_reply');--> statement-breakpoint
CREATE TYPE "public"."step_status" AS ENUM('started', 'succeeded', 'failed', 'skipped');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"details" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm_links" (
	"lead_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"contact_id" text,
	"deal_id" text,
	"payload_hash" text,
	"synced_at" timestamp with time zone,
	"lease_until" timestamp with time zone,
	"lease_id" uuid,
	CONSTRAINT "crm_links_lead_id_provider_pk" PRIMARY KEY("lead_id","provider")
);
--> statement-breakpoint
CREATE TABLE "emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL,
	"kind" "email_kind" NOT NULL,
	"intended_to" text NOT NULL,
	"delivered" boolean DEFAULT false NOT NULL,
	"subject" text NOT NULL,
	"html" text NOT NULL,
	"text_body" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" "email_status" NOT NULL,
	"provider_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "emails_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "external_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"step_run_id" uuid,
	"lead_id" uuid NOT NULL,
	"service" "service" NOT NULL,
	"operation" text NOT NULL,
	"http_status" integer,
	"ok" boolean NOT NULL,
	"retryable" boolean DEFAULT false NOT NULL,
	"duration_ms" integer NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lead_scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL,
	"version" smallint NOT NULL,
	"run_id" uuid,
	"source" "answer_source" NOT NULL,
	"fixture_key" text,
	"parts" jsonb,
	"sum" smallint NOT NULL,
	"score" smallint NOT NULL,
	"band" "band",
	"capped_by" text,
	"intent" text NOT NULL,
	"summary" text NOT NULL,
	"red_flags" text[] DEFAULT '{}'::text[] NOT NULL,
	"action" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"cache_read_tokens" integer DEFAULT 0 NOT NULL,
	"cache_write_tokens" integer DEFAULT 0 NOT NULL,
	"cost_usd" numeric(10, 6) DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lead_scores_run_id_unique" UNIQUE("run_id"),
	CONSTRAINT "lead_scores_version" UNIQUE("lead_id","version")
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visit_id" uuid,
	"is_sample" boolean DEFAULT false NOT NULL,
	"seed_id" text,
	"reference" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"zip" text NOT NULL,
	"project_type" text NOT NULL,
	"budget" text NOT NULL,
	"timeline" text NOT NULL,
	"message" text NOT NULL,
	"preferred_contact" text NOT NULL,
	"consent" boolean NOT NULL,
	"status" "lead_status" DEFAULT 'received' NOT NULL,
	"score" smallint,
	"band" "band",
	"job" text,
	"place" text,
	"key_reason" text,
	"next_step" text,
	"in_area" boolean NOT NULL,
	"spam_reason" text,
	"dedupe_key" text NOT NULL,
	"fingerprint" text NOT NULL,
	"public_token" text NOT NULL,
	CONSTRAINT "leads_public_token_unique" UNIQUE("public_token"),
	CONSTRAINT "leads_reference" UNIQUE NULLS NOT DISTINCT("visit_id","reference")
);
--> statement-breakpoint
CREATE TABLE "pipeline_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL,
	"trigger" "run_trigger" NOT NULL,
	"step" text NOT NULL,
	"status" "run_status" DEFAULT 'running' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "reply_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL,
	"version" smallint NOT NULL,
	"run_id" uuid,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"status" "draft_status" NOT NULL,
	"checks" jsonb NOT NULL,
	"edited" boolean DEFAULT false NOT NULL,
	"source" "answer_source" NOT NULL,
	"fixture_key" text,
	"model" text NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"cache_read_tokens" integer DEFAULT 0 NOT NULL,
	"cache_write_tokens" integer DEFAULT 0 NOT NULL,
	"cost_usd" numeric(10, 6) DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reply_drafts_run_id_unique" UNIQUE("run_id"),
	CONSTRAINT "reply_drafts_version" UNIQUE("lead_id","version")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "step_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"step" "step_name" NOT NULL,
	"attempt" smallint NOT NULL,
	"status" "step_status" NOT NULL,
	"skip_reason" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"duration_ms" integer,
	"error_code" text,
	"error_message" text,
	"output" jsonb,
	CONSTRAINT "step_runs_attempt" UNIQUE("run_id","step","attempt")
);
--> statement-breakpoint
CREATE TABLE "stopped_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"step" "step_name" NOT NULL,
	"attempts" smallint NOT NULL,
	"error_code" text NOT NULL,
	"error_message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolution" "resolution"
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visits" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"samples_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_links" ADD CONSTRAINT "crm_links_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emails" ADD CONSTRAINT "emails_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_calls" ADD CONSTRAINT "external_calls_step_run_id_step_runs_id_fk" FOREIGN KEY ("step_run_id") REFERENCES "public"."step_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_calls" ADD CONSTRAINT "external_calls_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_scores" ADD CONSTRAINT "lead_scores_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pipeline_runs" ADD CONSTRAINT "pipeline_runs_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reply_drafts" ADD CONSTRAINT "reply_drafts_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "step_runs" ADD CONSTRAINT "step_runs_run_id_pipeline_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."pipeline_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "step_runs" ADD CONSTRAINT "step_runs_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stopped_steps" ADD CONSTRAINT "stopped_steps_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stopped_steps" ADD CONSTRAINT "stopped_steps_run_id_pipeline_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."pipeline_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_lead" ON "audit_log" USING btree ("lead_id","created_at");--> statement-breakpoint
CREATE INDEX "emails_lead" ON "emails" USING btree ("lead_id","created_at");--> statement-breakpoint
CREATE INDEX "external_calls_lead" ON "external_calls" USING btree ("lead_id","created_at");--> statement-breakpoint
CREATE INDEX "leads_visit" ON "leads" USING btree ("visit_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "leads_dedupe" ON "leads" USING btree ("dedupe_key","created_at");--> statement-breakpoint
CREATE INDEX "leads_status" ON "leads" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "pipeline_runs_lead" ON "pipeline_runs" USING btree ("lead_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "pipeline_runs_one_at_a_time" ON "pipeline_runs" USING btree ("lead_id","step") WHERE "pipeline_runs"."status" = 'running';--> statement-breakpoint
CREATE UNIQUE INDEX "reply_drafts_one_reply" ON "reply_drafts" USING btree ("lead_id") WHERE "reply_drafts"."status" in ('sending', 'sent');--> statement-breakpoint
CREATE INDEX "step_runs_lead" ON "step_runs" USING btree ("lead_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "stopped_steps_open" ON "stopped_steps" USING btree ("lead_id","step") WHERE "stopped_steps"."resolved_at" is null;