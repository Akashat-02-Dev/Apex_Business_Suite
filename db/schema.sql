-- =========================================================================
-- APEX ENTERPRISE SUITE - ECOSYSTEM-WIDE UNIFIED DATABASE SCHEMA
-- Advanced Decoupled Modules 1-10
-- Features Strict Multi-Tenancy RLS & Forensic Audit Indexing Mappings
-- =========================================================================

-- Enable required cryptographic and UUID generation extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =========================================================================
-- TYPE DEFINITIONS
-- =========================================================================
CREATE TYPE tenant_status AS ENUM ('active', 'suspended', 'trialing', 'cancelled');
CREATE TYPE subscription_tier AS ENUM ('free', 'growth', 'enterprise');
CREATE TYPE user_status AS ENUM ('active', 'inactive', 'invited', 'suspended');
CREATE TYPE approval_status AS ENUM ('pending', 'l1_approved', 'approved', 'rejected');
CREATE TYPE attendance_status AS ENUM ('present', 'absent', 'late', 'half_day');
CREATE TYPE gl_account_type AS ENUM ('asset', 'liability', 'equity', 'revenue', 'expense');
CREATE TYPE location_type AS ENUM ('internal', 'vendor', 'customer', 'transit');
CREATE TYPE ticket_priority AS ENUM ('low', 'medium', 'high', 'critical');

-- =========================================================================
-- 1. CORE MULTI-TENANCY & IDENTITY INFRASTRUCTURE
-- =========================================================================
CREATE TABLE tenants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    subdomain VARCHAR(100) NOT NULL UNIQUE,
    custom_domain VARCHAR(255) UNIQUE,
    status tenant_status NOT NULL DEFAULT 'trialing',
    billing_tier subscription_tier NOT NULL DEFAULT 'free',
    subscription_expires_at TIMESTAMP WITH TIME ZONE,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_tenants_subdomain ON tenants(subdomain);

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    status user_status NOT NULL DEFAULT 'invited',
    mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    mfa_secret VARCHAR(128),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE user_profiles (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    phone_number VARCHAR(50),
    avatar_url VARCHAR(512),
    job_title VARCHAR(100),
    department_id UUID,
    locale VARCHAR(10) NOT NULL DEFAULT 'en-US',
    timezone VARCHAR(50) NOT NULL DEFAULT 'UTC',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, tenant_id)
);

CREATE INDEX idx_user_profiles_tenant ON user_profiles(tenant_id);

-- =========================================================================
-- 2. ADVANCED ROLE-BASED ACCESS CONTROL (RBAC)
-- =========================================================================
CREATE TABLE permissions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    code VARCHAR(100) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(100) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE roles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_tenant_role_name UNIQUE (tenant_id, name)
);

CREATE TABLE role_permissions (
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE user_roles (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, tenant_id, role_id)
);

CREATE INDEX idx_user_roles_user_tenant ON user_roles(user_id, tenant_id);

-- =========================================================================
-- 3. CRM & LIFECYCLE (CRM MODULE - 2.1)
-- =========================================================================
CREATE TABLE crm_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    industry VARCHAR(100),
    website VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE crm_contacts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    account_id UUID REFERENCES crm_accounts(id) ON DELETE SET NULL,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(255),
    phone VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE crm_deals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    account_id UUID REFERENCES crm_accounts(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    value NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    probability INTEGER NOT NULL DEFAULT 10,
    stage VARCHAR(100) NOT NULL DEFAULT 'prospecting', -- 'prospecting', 'qualification', 'proposal', 'negotiation', 'won', 'lost'
    assigned_to UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_crm_deals_tenant_stage ON crm_deals(tenant_id, stage);

-- =========================================================================
-- 4. DOUBLE-ENTRY GENERAL LEDGER (ACCOUNTING MODULE - 2.2)
-- =========================================================================
CREATE TABLE chart_of_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    code VARCHAR(50) NOT NULL,
    name VARCHAR(255) NOT NULL,
    type gl_account_type NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_tenant_gl_code UNIQUE (tenant_id, code)
);

CREATE TABLE general_ledger (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES chart_of_accounts(id) ON DELETE RESTRICT,
    transaction_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    debit NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    credit NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    description TEXT,
    reference_id UUID,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_debit_credit CHECK (
        (debit > 0 AND credit = 0) OR 
        (credit > 0 AND debit = 0)
    )
);

CREATE INDEX idx_gl_tenant_date ON general_ledger(tenant_id, transaction_date);

-- =========================================================================
-- 5. DOUBLE-ENTRY LOGISTICS & WAREHOUSE CONTROL (INVENTORY MODULE - 3.1)
-- =========================================================================
CREATE TABLE inventory_locations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    warehouse_zone VARCHAR(100) NOT NULL,
    type location_type NOT NULL DEFAULT 'internal',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    sku VARCHAR(100) NOT NULL,
    moving_average_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    reorder_min INTEGER NOT NULL DEFAULT 10,
    reorder_max INTEGER NOT NULL DEFAULT 100,
    stock INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_tenant_sku UNIQUE (tenant_id, sku)
);

CREATE TABLE stock_moves (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    lot_number VARCHAR(100),
    serial_number VARCHAR(100),
    source_location_id UUID NOT NULL REFERENCES inventory_locations(id) ON DELETE RESTRICT,
    dest_location_id UUID NOT NULL REFERENCES inventory_locations(id) ON DELETE RESTRICT,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_cost NUMERIC(12, 2) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_stock_moves_tenant_product ON stock_moves(tenant_id, product_id);

-- =========================================================================
-- 6. MRP & FINITE CAPACITY MANUFACTURING ROUTING (MRP - 3.2)
-- =========================================================================
CREATE TABLE bill_of_materials (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    finished_product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    component_product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    quantity_required INTEGER NOT NULL CHECK (quantity_required > 0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE work_centers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    cost_per_hour NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    capacity_units INTEGER NOT NULL DEFAULT 100,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- =========================================================================
-- 7. 3-WAY MATCHING SUPPLY CHAIN PROCUREMENT (PURCHASE MODULE - 3.3)
-- =========================================================================
CREATE TABLE purchase_orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    po_number VARCHAR(100) NOT NULL,
    vendor_name VARCHAR(255) NOT NULL,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    quantity_ordered INTEGER NOT NULL,
    unit_price NUMERIC(12, 2) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'draft',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE goods_received_notes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    purchase_order_id UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
    grn_number VARCHAR(100) NOT NULL,
    quantity_received INTEGER NOT NULL CHECK (quantity_received >= 0),
    status VARCHAR(50) NOT NULL DEFAULT 'cleared',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE vendor_bills (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    purchase_order_id UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
    bill_number VARCHAR(100) NOT NULL,
    quantity_billed INTEGER NOT NULL CHECK (quantity_billed >= 0),
    amount_billed NUMERIC(12, 2) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- =========================================================================
-- 8. CORE HRMS (BIOMETRIC ATTENDANCE & DYNAMIC PAYROLL)
-- =========================================================================
CREATE TABLE attendance (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    clock_in TIMESTAMP WITH TIME ZONE NOT NULL,
    clock_out TIMESTAMP WITH TIME ZONE,
    latitude_in DOUBLE PRECISION NOT NULL,
    longitude_in DOUBLE PRECISION NOT NULL,
    latitude_out DOUBLE PRECISION,
    longitude_out DOUBLE PRECISION,
    status attendance_status NOT NULL DEFAULT 'present',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE payroll (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pay_period_start DATE NOT NULL,
    pay_period_end DATE NOT NULL,
    base_salary NUMERIC(12, 2) NOT NULL,
    allowances NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    bonuses NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    tax_deductions NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    leave_deductions NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    net_salary NUMERIC(12, 2) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'draft',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE expense_claims (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount NUMERIC(12, 2) NOT NULL,
    currency VARCHAR(3) NOT NULL DEFAULT 'USD',
    merchant VARCHAR(255) NOT NULL,
    claim_date DATE NOT NULL,
    purpose TEXT NOT NULL,
    receipt_url VARCHAR(512),
    status approval_status NOT NULL DEFAULT 'pending',
    current_approver_id UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- =========================================================================
-- 9. ADDED MODULES: E-LEARNING (LMS) & E-SIGNATURES (MODULE 1 & 3)
-- =========================================================================
CREATE TABLE elearning_progress (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_name VARCHAR(255) NOT NULL,
    progress_percentage NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    completed BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE certificates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    credential_serial VARCHAR(100) NOT NULL UNIQUE, -- Cryptography-verified serial codes
    course_name VARCHAR(255) NOT NULL,
    issued_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE digital_signatures (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    payload_hash VARCHAR(64) NOT NULL, -- SHA-256 fingerprint of PDF
    signer_ip VARCHAR(50) NOT NULL,
    signed_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- =========================================================================
-- 10. ADDED MODULES: HRIS GRAPH DIRECTORY & ATS RECRUITMENT (MODULE 5)
-- =========================================================================
CREATE TABLE employee_reporting_lines (
    employee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    manager_id UUID REFERENCES users(id) ON DELETE SET NULL, -- Self-referential graph structure
    PRIMARY KEY (employee_id, tenant_id)
);

CREATE TABLE recruitment_candidates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL,
    resume_text TEXT, -- Text indexing candidates resume parsing
    assessment_score INTEGER DEFAULT 0,
    status VARCHAR(50) NOT NULL DEFAULT 'applied', -- 'applied', 'interview', 'assessment', 'onboarded'
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_recruitment_status ON recruitment_candidates(tenant_id, status);

-- =========================================================================
-- 11. ADDED MODULES: HELP-DESK SLAs & MARKETING CAMPAIGNS (MODULE 6 & 7)
-- =========================================================================
CREATE TABLE helpdesk_tickets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    priority ticket_priority NOT NULL DEFAULT 'medium',
    status VARCHAR(50) NOT NULL DEFAULT 'open', -- 'open', 'resolved', 'escalated'
    sla_deadline TIMESTAMP WITH TIME ZONE NOT NULL, -- SLA countdown timer deadline
    assigned_team_tier INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE marketing_journeys (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    customer_email VARCHAR(255) NOT NULL,
    campaign_name VARCHAR(255) NOT NULL,
    current_step VARCHAR(100) NOT NULL DEFAULT 'abandoned_checkout',
    triggered_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- =========================================================================
-- 12. ROW-LEVEL SECURITY ENFORCEMENT & GENERAL POLICIES
-- =========================================================================

-- Enable RLS on all dynamic multi-tenant tables
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE chart_of_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE general_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_moves ENABLE ROW LEVEL SECURITY;
ALTER TABLE bill_of_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE work_centers ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE goods_received_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendor_bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE elearning_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE digital_signatures ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_reporting_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE recruitment_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE helpdesk_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketing_journeys ENABLE ROW LEVEL SECURITY;

-- Helper function to extract tenant context safely
CREATE OR REPLACE FUNCTION get_current_tenant_id()
RETURNS UUID AS $$
BEGIN
    RETURN current_setting('app.current_tenant_id', true)::uuid;
EXCEPTION
    WHEN OTHERS THEN
        RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Write tenant isolation policies referencing our helper
CREATE POLICY tenant_isolation_profiles ON user_profiles FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_roles ON roles FOR ALL USING (tenant_id IS NULL OR tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_user_roles ON user_roles FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_crm_acc ON crm_accounts FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_crm_con ON crm_contacts FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_crm_dl ON crm_deals FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_coa ON chart_of_accounts FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_gl ON general_ledger FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_inv_loc ON inventory_locations FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_prod ON products FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_moves ON stock_moves FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_bom ON bill_of_materials FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_wc ON work_centers FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_po ON purchase_orders FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_grn ON goods_received_notes FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_bills ON vendor_bills FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_attendance ON attendance FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_payroll ON payroll FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_expenses ON expense_claims FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_lms ON elearning_progress FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_cert ON certificates FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_sign ON digital_signatures FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_reporting ON employee_reporting_lines FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_ats ON recruitment_candidates FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_helpdesk ON helpdesk_tickets FOR ALL USING (tenant_id = get_current_tenant_id());
CREATE POLICY tenant_isolation_mktg ON marketing_journeys FOR ALL USING (tenant_id = get_current_tenant_id());
