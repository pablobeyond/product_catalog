-- =====================================================
-- FRiENDi Mobile Product Catalog Database Schema
-- Bootstrap script for local/dev Postgres
-- Safe to re-run (uses IF NOT EXISTS / ON CONFLICT DO NOTHING)
-- =====================================================

-- =====================================================
-- EXTENSIONS
-- =====================================================
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =====================================================
-- SYSTEM TABLES
-- =====================================================
CREATE TABLE IF NOT EXISTS pc_users (
    user_id SERIAL PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(256) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('Editor', 'Approver', 'Admin')),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_login TIMESTAMP
);

CREATE TABLE IF NOT EXISTS pc_workflow_status (
    status_id INTEGER PRIMARY KEY,
    status_name VARCHAR(50) NOT NULL UNIQUE,
    status_description VARCHAR(200),
    can_transition_to VARCHAR(200)
);

INSERT INTO pc_workflow_status (status_id, status_name, status_description, can_transition_to) VALUES
(1, 'Draft', 'Initial state - being edited', 'Pending Approval'),
(2, 'Pending Approval', 'Submitted for review', 'Approved,Draft'),
(3, 'Approved', 'Approved by approver', 'Published,Draft'),
(4, 'Published', 'Live in production', 'Draft')
ON CONFLICT (status_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS pc_audit_trail (
    audit_id SERIAL PRIMARY KEY,
    table_name VARCHAR(100) NOT NULL,
    record_id INTEGER NOT NULL,
    action VARCHAR(20) NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE', 'STATUS_CHANGE')),
    old_values JSONB,
    new_values JSONB,
    changed_by INTEGER REFERENCES pc_users(user_id),
    changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    change_reason VARCHAR(500),
    workflow_status VARCHAR(50),
    ip_address VARCHAR(45)
);

CREATE TABLE IF NOT EXISTS pc_email_config (
    config_id SERIAL PRIMARY KEY,
    notification_type VARCHAR(50) NOT NULL,
    is_enabled BOOLEAN DEFAULT TRUE,
    recipient_role VARCHAR(20),
    email_template TEXT,
    subject_template VARCHAR(200),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_email_config_notification_role
  ON pc_email_config(notification_type, recipient_role);

INSERT INTO pc_email_config (notification_type, recipient_role, subject_template) VALUES
('PENDING_APPROVAL', 'Approver', '[FRiENDi Catalog] Items pending your approval'),
('APPROVED', 'Editor', '[FRiENDi Catalog] Your changes have been approved'),
('REJECTED', 'Editor', '[FRiENDi Catalog] Changes require revision'),
('PUBLISHED', 'Admin', '[FRiENDi Catalog] Items published to production')
ON CONFLICT (notification_type, recipient_role) DO NOTHING;

-- =====================================================
-- PRODUCT TEMPLATES
-- =====================================================
CREATE TABLE IF NOT EXISTS pc_product_templates (
    id SERIAL PRIMARY KEY,
    template_name VARCHAR(100) NOT NULL UNIQUE,
    display_name VARCHAR(100) NOT NULL,
    category VARCHAR(50) NOT NULL CHECK (category IN ('plans', 'payg_rates', 'roaming', 'vas', 'short_codes')),
    description TEXT,
    base_table VARCHAR(100) NOT NULL,
    discriminator_field VARCHAR(50) NOT NULL,
    discriminator_value VARCHAR(50) NOT NULL,
    required_fields JSONB NOT NULL DEFAULT '[]'::JSONB,
    optional_fields JSONB NOT NULL DEFAULT '[]'::JSONB,
    jsonb_schema JSONB NOT NULL DEFAULT '{}'::JSONB,
    ui_config JSONB NOT NULL DEFAULT '{}'::JSONB,
    is_active BOOLEAN DEFAULT TRUE,
    is_system BOOLEAN DEFAULT FALSE,
    parent_template_id INTEGER REFERENCES pc_product_templates(id),
    created_by INTEGER REFERENCES pc_users(user_id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (base_table, discriminator_value)
);

-- =====================================================
-- CONSOLIDATED PRODUCT TABLES
-- =====================================================
CREATE TABLE IF NOT EXISTS pc_plans (
    id SERIAL PRIMARY KEY,
    plan_type VARCHAR(50) NOT NULL CHECK (plan_type IN ('combo', 'standalone', 'idd', 'roam_gcc', 'daily_capped')),
    retail_price DECIMAL(10,2) NOT NULL,
    vat_rate DECIMAL(4,2) DEFAULT 0.15,
    collected_revenue DECIMAL(10,2),
    vat_amount DECIMAL(10,2),
    product_type VARCHAR(50),
    validity VARCHAR(20),
    event_id INTEGER,
    atl_btl VARCHAR(10),
    product_name_qlik VARCHAR(200),
    event_description VARCHAR(200),
    launch_date DATE,
    end_date VARCHAR(20),
    counter_description TEXT,
    counter_id VARCHAR(100),
    comments TEXT,
    volume_allocations JSONB DEFAULT '{}'::JSONB,
    revenue_splits JSONB DEFAULT '{}'::JSONB,
    standalone_prices JSONB DEFAULT '{}'::JSONB,
    sre_values JSONB DEFAULT '{}'::JSONB,
    extended_attributes JSONB DEFAULT '{}'::JSONB,
    workflow_status VARCHAR(50) DEFAULT 'Draft',
    created_by INTEGER REFERENCES pc_users(user_id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_by INTEGER REFERENCES pc_users(user_id),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    approved_by INTEGER REFERENCES pc_users(user_id),
    approved_at TIMESTAMP,
    published_at TIMESTAMP,
    version INTEGER DEFAULT 1
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_plans_event_id_type
  ON pc_plans(event_id, plan_type)
  WHERE event_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS pc_payg_rates (
    id SERIAL PRIMARY KEY,
    rate_type VARCHAR(50) NOT NULL CHECK (rate_type IN ('base', 'idd')),
    launch_date DATE,
    description VARCHAR(200),
    country VARCHAR(100),
    rate DECIMAL(10,4) NOT NULL,
    rate_details JSONB DEFAULT '{}'::JSONB,
    source_ref VARCHAR(100),
    workflow_status VARCHAR(50) DEFAULT 'Draft',
    created_by INTEGER REFERENCES pc_users(user_id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_by INTEGER REFERENCES pc_users(user_id),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    approved_by INTEGER REFERENCES pc_users(user_id),
    approved_at TIMESTAMP,
    published_at TIMESTAMP,
    version INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS pc_roaming_zones (
    id SERIAL PRIMARY KEY,
    zone_type VARCHAR(50) NOT NULL CHECK (zone_type IN ('moc', 'mtc', 'sms')),
    roaming_zone VARCHAR(100) NOT NULL,
    country_operator VARCHAR(150),
    country VARCHAR(150),
    prefix INTEGER,
    zone_attributes JSONB DEFAULT '{}'::JSONB,
    workflow_status VARCHAR(50) DEFAULT 'Draft',
    created_by INTEGER REFERENCES pc_users(user_id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_by INTEGER REFERENCES pc_users(user_id),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    approved_by INTEGER REFERENCES pc_users(user_id),
    approved_at TIMESTAMP,
    published_at TIMESTAMP,
    version INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS pc_roaming_rates (
    id SERIAL PRIMARY KEY,
    rate_type VARCHAR(50) NOT NULL CHECK (rate_type IN ('moc_voice', 'sms')),
    source_zone VARCHAR(100) NOT NULL,
    destination VARCHAR(100),
    rate DECIMAL(10,2),
    rate_details JSONB DEFAULT '{}'::JSONB,
    workflow_status VARCHAR(50) DEFAULT 'Draft',
    created_by INTEGER REFERENCES pc_users(user_id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_by INTEGER REFERENCES pc_users(user_id),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    approved_by INTEGER REFERENCES pc_users(user_id),
    approved_at TIMESTAMP,
    published_at TIMESTAMP,
    version INTEGER DEFAULT 1,
    UNIQUE (rate_type, source_zone, destination)
);

CREATE TABLE IF NOT EXISTS pc_vas (
    id SERIAL PRIMARY KEY,
    vas_type VARCHAR(50) NOT NULL CHECK (vas_type IN ('service', 'bonus_recharge')),
    retail_price DECIMAL(10,2),
    vat_rate DECIMAL(4,2) DEFAULT 0.15,
    collected_revenue DECIMAL(10,2),
    vat_amount DECIMAL(10,2),
    service_type VARCHAR(100),
    volume VARCHAR(50),
    validity VARCHAR(20),
    event_id VARCHAR(20),
    atl_btl VARCHAR(10),
    product_name_qlik VARCHAR(100),
    event_description VARCHAR(200),
    launch_date DATE,
    end_date VARCHAR(20),
    counter_description VARCHAR(500),
    comments TEXT,
    vas_attributes JSONB DEFAULT '{}'::JSONB,
    workflow_status VARCHAR(50) DEFAULT 'Draft',
    created_by INTEGER REFERENCES pc_users(user_id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_by INTEGER REFERENCES pc_users(user_id),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    approved_by INTEGER REFERENCES pc_users(user_id),
    approved_at TIMESTAMP,
    published_at TIMESTAMP,
    version INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS pc_short_codes (
    id SERIAL PRIMARY KEY,
    code_type VARCHAR(50) NOT NULL CHECK (code_type IN ('voice_service', 'government')),
    anumber BIGINT NOT NULL,
    description VARCHAR(200),
    retail_price_sar DECIMAL(10,2),
    cost_stc_sar DECIMAL(10,4),
    revenue_stc_sar DECIMAL(10,2),
    code_attributes JSONB DEFAULT '{}'::JSONB,
    workflow_status VARCHAR(50) DEFAULT 'Draft',
    created_by INTEGER REFERENCES pc_users(user_id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_by INTEGER REFERENCES pc_users(user_id),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    approved_by INTEGER REFERENCES pc_users(user_id),
    approved_at TIMESTAMP,
    published_at TIMESTAMP,
    version INTEGER DEFAULT 1
);

-- =====================================================
-- INDEXES
-- =====================================================
CREATE INDEX IF NOT EXISTS idx_audit_table ON pc_audit_trail(table_name);
CREATE INDEX IF NOT EXISTS idx_audit_record ON pc_audit_trail(record_id);
CREATE INDEX IF NOT EXISTS idx_audit_changed_at ON pc_audit_trail(changed_at);

CREATE INDEX IF NOT EXISTS idx_plans_type ON pc_plans(plan_type);
CREATE INDEX IF NOT EXISTS idx_plans_event_id ON pc_plans(event_id);
CREATE INDEX IF NOT EXISTS idx_plans_workflow ON pc_plans(workflow_status);
CREATE INDEX IF NOT EXISTS idx_plans_volume_gin ON pc_plans USING GIN (volume_allocations);

CREATE INDEX IF NOT EXISTS idx_payg_rates_type ON pc_payg_rates(rate_type);
CREATE INDEX IF NOT EXISTS idx_payg_rates_country ON pc_payg_rates(country);

CREATE INDEX IF NOT EXISTS idx_roaming_zones_type ON pc_roaming_zones(zone_type);
CREATE INDEX IF NOT EXISTS idx_roaming_zones_zone ON pc_roaming_zones(roaming_zone);

CREATE INDEX IF NOT EXISTS idx_roaming_rates_type ON pc_roaming_rates(rate_type);
CREATE INDEX IF NOT EXISTS idx_roaming_rates_source ON pc_roaming_rates(source_zone);

CREATE INDEX IF NOT EXISTS idx_vas_type ON pc_vas(vas_type);
CREATE INDEX IF NOT EXISTS idx_vas_attributes_gin ON pc_vas USING GIN (vas_attributes);

CREATE INDEX IF NOT EXISTS idx_short_codes_type ON pc_short_codes(code_type);
CREATE INDEX IF NOT EXISTS idx_short_codes_anumber ON pc_short_codes(anumber);

CREATE INDEX IF NOT EXISTS idx_templates_category ON pc_product_templates(category);
CREATE INDEX IF NOT EXISTS idx_templates_active ON pc_product_templates(is_active);

-- =====================================================
-- VIEWS
-- =====================================================
CREATE OR REPLACE VIEW v_pending_approvals AS
SELECT 'Plans' as category, plan_type as product_type, id, event_id as identifier, retail_price, updated_at, updated_by
FROM pc_plans WHERE workflow_status = 'Pending Approval'
UNION ALL
SELECT 'PAYG Rates', rate_type, id, NULL, rate, updated_at, updated_by
FROM pc_payg_rates WHERE workflow_status = 'Pending Approval'
UNION ALL
SELECT 'VAS', vas_type, id, NULL, retail_price, updated_at, updated_by
FROM pc_vas WHERE workflow_status = 'Pending Approval'
UNION ALL
SELECT 'Roaming Zones', zone_type, id, NULL, NULL, updated_at, updated_by
FROM pc_roaming_zones WHERE workflow_status = 'Pending Approval'
UNION ALL
SELECT 'Roaming Rates', rate_type, id, NULL, rate, updated_at, updated_by
FROM pc_roaming_rates WHERE workflow_status = 'Pending Approval'
UNION ALL
SELECT 'Short Codes', code_type, id, anumber::INTEGER, retail_price_sar, updated_at, updated_by
FROM pc_short_codes WHERE workflow_status = 'Pending Approval';

-- =====================================================
-- DEFAULT PRODUCT TEMPLATES (system)
-- =====================================================
INSERT INTO pc_product_templates
  (template_name, display_name, category, description, base_table, discriminator_field, discriminator_value, is_system, required_fields, optional_fields, jsonb_schema, ui_config)
VALUES
('combo_plan', 'Combo Plan', 'plans', 'Bundled plans combining data, voice, and streaming services', 'pc_plans', 'plan_type', 'combo', TRUE,
 '[{"name":"retail_price","type":"decimal","label":"Retail Price (SAR)","validation":{"required":true,"min":0}},{"name":"event_id","type":"integer","label":"Event ID","validation":{"required":true}},{"name":"validity","type":"select","label":"Validity","options":["7D","14D","30D","60D","90D"],"validation":{"required":true}}]'::JSONB,
 '[{"name":"comments","type":"textarea","label":"Comments"}]'::JSONB,
 '{"volume_allocations":{"properties":{"data_volume":{"type":"string"},"data_bonus":{"type":"string"},"nat_voice":{"type":"string"},"voice_intl":{"type":"string"},"streaming_services":{"type":"string"}}}}'::JSONB,
 '{"form_sections":[{"title":"Basic Info","fields":["retail_price","event_id","validity","atl_btl"]},{"title":"Volumes","fields":["volume_allocations.*"],"collapsible":true}],"grid_columns":["event_id","retail_price","validity","workflow_status"]}'::JSONB),

('standalone_plan', 'Standalone Plan', 'plans', 'Individual data or voice plans sold separately', 'pc_plans', 'plan_type', 'standalone', TRUE,
 '[{"name":"retail_price","type":"decimal","label":"Retail Price (SAR)","validation":{"required":true,"min":0}},{"name":"event_id","type":"integer","label":"Event ID","validation":{"required":true}}]'::JSONB,
 '[{"name":"comments","type":"textarea","label":"Comments"}]'::JSONB,
 '{"volume_allocations":{"properties":{"data_volume":{"type":"string"},"nat_intl_voice":{"type":"string"}}}}'::JSONB,
 '{"grid_columns":["event_id","retail_price","product_type","workflow_status"]}'::JSONB),

('idd_plan', 'IDD Plan', 'plans', 'International Direct Dialing plans for calls to specific countries', 'pc_plans', 'plan_type', 'idd', TRUE,
 '[{"name":"retail_price","type":"decimal","label":"Retail Price (SAR)","validation":{"required":true}},{"name":"event_id","type":"integer","label":"Event ID","validation":{"required":true}}]'::JSONB,
 '[]'::JSONB,
 '{"volume_allocations":{"properties":{"moh_minutes":{"type":"string","label":"Minutes to Home Country"}}}}'::JSONB,
 '{"grid_columns":["event_id","retail_price","validity","workflow_status"]}'::JSONB),

('roam_gcc_plan', 'Roam GCC Unlimited', 'plans', 'Unlimited roaming packages for GCC countries', 'pc_plans', 'plan_type', 'roam_gcc', TRUE,
 '[{"name":"retail_price","type":"decimal","label":"Retail Price (SAR)","validation":{"required":true}},{"name":"event_id","type":"integer","label":"Event ID","validation":{"required":true}}]'::JSONB,
 '[]'::JSONB,
 '{"volume_allocations":{"properties":{"data_volume":{"type":"string"},"moh":{"type":"string"},"mol":{"type":"string"},"mt":{"type":"string"}}}}'::JSONB,
 '{"grid_columns":["event_id","retail_price","validity","workflow_status"]}'::JSONB),

('daily_capped_plan', 'Daily Capped Plan', 'plans', 'Daily capped data/voice plans with fixed daily limits', 'pc_plans', 'plan_type', 'daily_capped', TRUE,
 '[{"name":"retail_price","type":"decimal","label":"Retail Price (SAR)","validation":{"required":true}},{"name":"event_id","type":"integer","label":"Event ID","validation":{"required":true}}]'::JSONB,
 '[]'::JSONB,
 '{"volume_allocations":{"properties":{"data_volume":{"type":"string","label":"Daily Data Cap"},"nat_voice":{"type":"string","label":"Daily Voice Cap"}}}}'::JSONB,
 '{"grid_columns":["event_id","retail_price","validity","workflow_status"]}'::JSONB),

('payg_base', 'PAYG Base Rates', 'payg_rates', 'Pay-As-You-Go base rates for data and voice', 'pc_payg_rates', 'rate_type', 'base', TRUE,
 '[{"name":"description","type":"string","label":"Description","validation":{"required":true}},{"name":"rate","type":"decimal","label":"Rate (SAR)","validation":{"required":true}}]'::JSONB,
 '[]'::JSONB, '{}'::JSONB,
 '{"grid_columns":["description","rate","source_ref","workflow_status"]}'::JSONB),

('payg_idd', 'PAYG IDD Rates', 'payg_rates', 'Pay-As-You-Go international dialing rates by country', 'pc_payg_rates', 'rate_type', 'idd', TRUE,
 '[{"name":"country","type":"string","label":"Country","validation":{"required":true}},{"name":"rate","type":"decimal","label":"Rate (SAR)","validation":{"required":true}}]'::JSONB,
 '[]'::JSONB,
 '{"rate_details":{"properties":{"idd_rate_marketing":{"type":"number"},"idd_rate_in":{"type":"number"}}}}'::JSONB,
 '{"grid_columns":["country","rate","workflow_status"]}'::JSONB),

('vas_service', 'VAS Service', 'vas', 'Value-added services including credit transfer, DCB, and premium services', 'pc_vas', 'vas_type', 'service', TRUE,
 '[{"name":"service_type","type":"string","label":"Service Type","validation":{"required":true}}]'::JSONB,
 '[]'::JSONB, '{}'::JSONB,
 '{"grid_columns":["service_type","retail_price","validity","workflow_status"]}'::JSONB),

('bonus_recharge', 'Bonus on Recharge', 'vas', 'Bonus allocations for recharge denominations', 'pc_vas', 'vas_type', 'bonus_recharge', TRUE,
 '[{"name":"vas_attributes.recharge_denomination","type":"decimal","label":"Recharge Amount","validation":{"required":true}}]'::JSONB,
 '[]'::JSONB,
 '{"vas_attributes":{"properties":{"recharge_denomination":{"type":"number"},"bonus_percent":{"type":"number"},"bonus_amount":{"type":"number"},"bonus_validity_days":{"type":"integer"}}}}'::JSONB,
 '{"grid_columns":["vas_attributes.recharge_denomination","vas_attributes.bonus_amount","workflow_status"]}'::JSONB),

('short_code_voice', 'Voice Service Short Codes', 'short_codes', 'Special voice services short codes', 'pc_short_codes', 'code_type', 'voice_service', TRUE,
 '[{"name":"anumber","type":"integer","label":"Short Code","validation":{"required":true}}]'::JSONB,
 '[]'::JSONB, '{}'::JSONB,
 '{"grid_columns":["anumber","description","retail_price_sar","workflow_status"]}'::JSONB),

('short_code_govt', 'Government Short Codes', 'short_codes', 'Government and emergency short codes', 'pc_short_codes', 'code_type', 'government', TRUE,
 '[{"name":"anumber","type":"integer","label":"Short Code","validation":{"required":true}}]'::JSONB,
 '[]'::JSONB, '{}'::JSONB,
 '{"grid_columns":["anumber","description","retail_price_sar","workflow_status"]}'::JSONB)
ON CONFLICT (template_name) DO NOTHING;

-- =====================================================
-- DEFAULT ADMIN USER (dev bootstrap)
-- =====================================================
-- NOTE: Replace password_hash after wiring up BCrypt in the application layer.
INSERT INTO pc_users (username, email, password_hash, role)
VALUES ('admin', 'admin@friendi.com.sa', 'CHANGE_THIS_HASH', 'Admin')
ON CONFLICT (username) DO NOTHING;

