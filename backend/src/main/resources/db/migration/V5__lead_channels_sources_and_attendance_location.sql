CREATE TABLE lead_channels (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL UNIQUE,
    name text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE source_lead (LIKE lead_channels INCLUDING ALL);
INSERT INTO lead_channels(id, code, name) VALUES
 ('baf00000-0000-4000-8000-000000000001', 'KEBUN', 'Kebun'),
 ('baf00000-0000-4000-8000-000000000002', 'NON_KEBUN', 'Non Kebun');
INSERT INTO source_lead(code, name) VALUES ('own_lead', 'Own Lead'), ('campaign', 'Campaign');
ALTER TABLE leads ADD COLUMN channel_id uuid NOT NULL DEFAULT 'baf00000-0000-4000-8000-000000000002' REFERENCES lead_channels(id);
ALTER TABLE leads ADD COLUMN source_lead_id uuid REFERENCES source_lead(id);
CREATE INDEX idx_leads_channel ON leads(channel_id);
CREATE INDEX idx_leads_source ON leads(source_lead_id);
ALTER TABLE attendance ADD COLUMN latitude double precision,
 ADD COLUMN longitude double precision, ADD COLUMN location_name text,
 ADD CONSTRAINT attendance_location_valid CHECK (
   (latitude IS NULL AND longitude IS NULL) OR
   (latitude IS NOT NULL AND longitude IS NOT NULL AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)
 );
