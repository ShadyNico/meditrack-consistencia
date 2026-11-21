-- =====================================================================
--  MediTrack — esquema PostgreSQL
--  Fuente de referencia: https://github.com/dilnazgrewal/MediTrack
--  (el repositorio original define el modelo con SQLAlchemy en models.py;
--   no incluye script SQL, por lo que este DDL se derivó de esos modelos).
--
--  Adaptaciones documentadas (ver README, sección "Cambios al esquema"):
--   * Se tradujo el modelo ORM a DDL nativo de PostgreSQL.
--   * Se añadieron restricciones CHECK (stock >= 0, cantidades > 0,
--     estados válidos, grupo sanguíneo y género válidos).
--   * appointments: columnas reason y completed_at.
--   * prescriptions: diagnosis, created_by, dispatch_status, dispatch_reference.
--   * prescription_medicines: quantity (unidades a dispensar).
--   * medicines: is_discontinued (mencionado en el README original).
--   * Tablas de soporte nuevas: app_users (usuarios de prueba para el Proxy)
--     y audit_log (auditoría del Proxy y del Observer).
-- =====================================================================

SET client_min_messages = warning;

-- ---------------------------------------------------------------------
-- Departamentos (catálogo)
-- ---------------------------------------------------------------------
CREATE TABLE departments (
    department_id  SERIAL PRIMARY KEY,
    name           VARCHAR(100) NOT NULL UNIQUE
);

-- ---------------------------------------------------------------------
-- Doctors
-- ---------------------------------------------------------------------
CREATE TABLE doctors (
    doctor_id         SERIAL PRIMARY KEY,
    full_name         VARCHAR(150) NOT NULL,
    specialization    VARCHAR(100) NOT NULL,
    email             VARCHAR(150) UNIQUE,
    department_id     INT NOT NULL REFERENCES departments(department_id),
    years_experience  INT DEFAULT 0 CONSTRAINT chk_doctor_experience CHECK (years_experience >= 0),
    is_active         BOOLEAN NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Patients  (entidad principal del CRUD; eliminación lógica con is_active)
-- ---------------------------------------------------------------------
CREATE TABLE patients (
    patient_id     SERIAL PRIMARY KEY,
    full_name      VARCHAR(150) NOT NULL CONSTRAINT chk_patient_name CHECK (length(btrim(full_name)) > 0),
    date_of_birth  DATE NOT NULL,
    gender         VARCHAR(1) CONSTRAINT chk_patient_gender CHECK (gender IN ('M', 'F', 'O')),
    email          VARCHAR(150) UNIQUE,
    blood_group    VARCHAR(3) CONSTRAINT chk_patient_blood CHECK (blood_group IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ
);

-- ---------------------------------------------------------------------
-- Appointments
-- ---------------------------------------------------------------------
CREATE TABLE appointments (
    appointment_id    SERIAL PRIMARY KEY,
    patient_id        INT NOT NULL REFERENCES patients(patient_id),
    doctor_id         INT NOT NULL REFERENCES doctors(doctor_id),
    appointment_date  DATE NOT NULL,
    appointment_time  TIME NOT NULL,
    reason            VARCHAR(255),
    status            VARCHAR(20) NOT NULL DEFAULT 'scheduled'
                      CONSTRAINT chk_appointment_status CHECK (status IN ('scheduled', 'completed', 'cancelled')),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at      TIMESTAMPTZ,
    -- Un médico no puede tener dos citas en el mismo horario (regla original)
    CONSTRAINT uq_doctor_slot UNIQUE (doctor_id, appointment_date, appointment_time),
    -- Una cita está completada si y solo si tiene fecha de atención
    CONSTRAINT chk_completed_at CHECK ((status = 'completed') = (completed_at IS NOT NULL))
);

CREATE INDEX idx_appointments_patient ON appointments(patient_id);
CREATE INDEX idx_appointments_status  ON appointments(status);

-- ---------------------------------------------------------------------
-- Medicines (inventario que se descuenta en la operación principal)
-- ---------------------------------------------------------------------
CREATE TABLE medicines (
    medicine_id      SERIAL PRIMARY KEY,
    name             VARCHAR(120) NOT NULL UNIQUE,
    unit_price       NUMERIC(10,2) NOT NULL DEFAULT 0 CONSTRAINT chk_medicine_price CHECK (unit_price >= 0),
    stock_quantity   INT NOT NULL DEFAULT 0 CONSTRAINT chk_stock_non_negative CHECK (stock_quantity >= 0),
    is_discontinued  BOOLEAN NOT NULL DEFAULT FALSE
);

-- ---------------------------------------------------------------------
-- Prescriptions (una por cita atendida: UNIQUE appointment_id)
-- ---------------------------------------------------------------------
CREATE TABLE prescriptions (
    prescription_id     SERIAL PRIMARY KEY,
    appointment_id      INT NOT NULL UNIQUE REFERENCES appointments(appointment_id),
    diagnosis           VARCHAR(255) NOT NULL,
    notes               TEXT,
    created_by          VARCHAR(50) NOT NULL,
    dispatch_status     VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE'
                        CONSTRAINT chk_dispatch_status CHECK (dispatch_status IN ('PENDIENTE', 'ENVIADA')),
    dispatch_reference  VARCHAR(80),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Prescription_medicines (detalle N:M receta ↔ medicamento)
-- ---------------------------------------------------------------------
CREATE TABLE prescription_medicines (
    id                 SERIAL PRIMARY KEY,
    prescription_id    INT NOT NULL REFERENCES prescriptions(prescription_id) ON DELETE CASCADE,
    medicine_id        INT NOT NULL REFERENCES medicines(medicine_id),
    dosage             VARCHAR(60) NOT NULL,
    frequency_per_day  INT NOT NULL CONSTRAINT chk_frequency CHECK (frequency_per_day > 0),
    duration_days      INT NOT NULL CONSTRAINT chk_duration CHECK (duration_days > 0),
    quantity           INT NOT NULL CONSTRAINT chk_quantity_positive CHECK (quantity > 0),
    CONSTRAINT uq_prescription_medicine UNIQUE (prescription_id, medicine_id)
);

-- ---------------------------------------------------------------------
-- Soporte: usuarios de prueba (identidad simulada para el Proxy)
-- ---------------------------------------------------------------------
CREATE TABLE app_users (
    username   VARCHAR(50) PRIMARY KEY,
    full_name  VARCHAR(150) NOT NULL,
    role       VARCHAR(20) NOT NULL CONSTRAINT chk_user_role CHECK (role IN ('DOCTOR', 'RECEPCIONISTA', 'ADMIN')),
    doctor_id  INT REFERENCES doctors(doctor_id),
    is_active  BOOLEAN NOT NULL DEFAULT TRUE
);

-- ---------------------------------------------------------------------
-- Soporte: auditoría (escrita por el Proxy y por AuditObserver)
-- ---------------------------------------------------------------------
CREATE TABLE audit_log (
    audit_id    BIGSERIAL PRIMARY KEY,
    event_type  VARCHAR(60) NOT NULL,
    username    VARCHAR(50),
    entity      VARCHAR(40),
    entity_id   INT,
    outcome     VARCHAR(20) NOT NULL,
    detail      JSONB,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_created ON audit_log(created_at DESC);
